import hashlib
import os
import re
import secrets
from collections import Counter
from datetime import timedelta, timezone
from typing import Annotated, Literal

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, ConfigDict, StringConstraints
from pwdlib import PasswordHash
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as OrmSession

from intelligence import MAX_BYTES, CategoryName, ExtractionError, embed, extract, mapping_label, pages_from_upload, retrieve, similarity
from models import Audit, Citation, Criterion, Document, Evaluation, Framework, LoginSession, Mapping, ReaderSession, Review, Section, Session, User, now

app = FastAPI(title="RegLens AI", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
passwords = PasswordHash.recommended()
dummy_password_hash = passwords.hash(secrets.token_urlsafe(24))
COOKIE = "reglens_session"


def db():
    with Session() as connection:
        yield connection


DB = Annotated[OrmSession, Depends(db)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]
RoleName = Literal["administrator", "analyst", "reviewer"]
Classification = Literal["overlap", "partial", "unique"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Input):
    email: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class NewUser(Credentials):
    role: RoleName


class Correction(Input):
    requirement: ShortText
    category: CategoryName


class Decision(Input):
    decision: Literal["approved", "rejected"]
    classification: Classification
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1200)] = ""


class Question(Input):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=400)]


class Generate(Input):
    method: Literal["cosine", "jaccard", "embedding"] = "cosine"


def digest(value):
    return hashlib.sha256(value).hexdigest()


def audit(connection, user, action, **details):
    connection.add(Audit(actor_id=user.id if user else None, action=action, details=details))


@app.middleware("http")
async def same_origin(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        allowed = os.getenv("PUBLIC_ORIGIN")
        if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin != (allowed or str(request.base_url).rstrip("/"))):
            return Response(status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


def user_session(request: Request, connection: DB):
    token = request.cookies.get(COOKIE, "")
    if not token or len(token) > 100:
        raise HTTPException(401, "Sign in to continue.")
    session = connection.get(LoginSession, digest(token.encode()))
    if not session or session.expires_at.replace(tzinfo=timezone.utc) <= now():
        raise HTTPException(401, "Session expired. Sign in again.")
    user = connection.get(User, session.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Account unavailable.")
    return user


def permitted(*roles):
    def guard(user: Annotated[User, Depends(user_session)]):
        if user.role != "administrator" and user.role not in roles:
            raise HTTPException(403, "Your role cannot perform this action.")
        return user

    return Depends(guard)


CurrentUser = Annotated[User, Depends(user_session)]
Analyst = Annotated[User, permitted("analyst")]
Reviewer = Annotated[User, permitted("reviewer")]
Admin = Annotated[User, permitted()]


def public_user(user):
    return {"id": user.id, "email": user.email, "role": user.role}


@app.get("/api/health")
def health(connection: DB):
    connection.execute(select(1))
    return {"status": "ok"}


@app.post("/api/login")
def login(body: Credentials, response: Response, request: Request, connection: DB):
    user = connection.scalar(select(User).where(User.email == body.email.lower()))
    valid = passwords.verify(body.password, user.password_hash if user else dummy_password_hash)
    if not user or not valid or not user.active:
        raise HTTPException(401, "Invalid email or password.")
    old_token = request.cookies.get(COOKIE, "")
    if old_token and len(old_token) <= 100:
        previous = connection.get(LoginSession, digest(old_token.encode()))
        if previous:
            connection.delete(previous)
    token = secrets.token_urlsafe(32)
    connection.add(LoginSession(token_hash=digest(token.encode()), user_id=user.id, expires_at=now() + timedelta(hours=8)))
    audit(connection, user, "login")
    connection.commit()
    response.set_cookie(COOKIE, token, max_age=28800, httponly=True, samesite="strict",
                        secure=os.getenv("COOKIE_SECURE") == "1", path="/api")
    return public_user(user)


@app.post("/api/logout", status_code=204)
def logout(request: Request, response: Response, connection: DB):
    token = request.cookies.get(COOKIE, "")
    if token and len(token) <= 100:
        session = connection.get(LoginSession, digest(token.encode()))
        if session:
            connection.delete(session)
            connection.commit()
    response.delete_cookie(COOKIE, path="/api")


@app.get("/api/me")
def me(user: CurrentUser):
    return public_user(user)


@app.post("/api/users", status_code=201)
def create_user(body: NewUser, user: Admin, connection: DB):
    if len(body.password) < 12 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", body.email):
        raise HTTPException(422, "Enter a valid email and a password of at least 12 characters.")
    account = User(email=body.email.lower(), password_hash=passwords.hash(body.password), role=body.role)
    try:
        connection.add(account)
        connection.flush()
        audit(connection, user, "create_user", user_id=account.id, role=account.role)
        connection.commit()
    except IntegrityError as exc:
        connection.rollback()
        raise HTTPException(409, "That email is already registered.") from exc
    return public_user(account)


def document_data(document, framework):
    return {"id": document.id, "filename": document.filename, "framework": framework,
            "size_bytes": document.size_bytes, "status": document.status, "extractor": document.extractor,
            "error": document.error, "created_at": document.created_at}


@app.post("/api/documents", status_code=201)
def upload_document(user: Analyst, connection: DB, file: Annotated[UploadFile, File()],
                    framework: Annotated[str, Form(min_length=1, max_length=120)],
                    extractor: Annotated[Literal["baseline", "llm"], Form()] = "baseline"):
    filename = re.split(r"[/\\]", file.filename or "")[-1]
    framework = " ".join(framework.split())
    if not framework or not filename or len(filename) > 255 or any(ord(char) < 32 for char in filename):
        raise HTTPException(422, "Enter a framework and a valid filename.")
    payload = file.file.read(MAX_BYTES + 1)
    try:
        pages = pages_from_upload(filename, payload)
    except ExtractionError as exc:
        raise HTTPException(422, str(exc)) from exc

    fingerprint = digest(payload)
    try:
        group = connection.scalar(select(Framework).where(Framework.name == framework))
        if not group:
            try:
                with connection.begin_nested():
                    group = Framework(name=framework)
                    connection.add(group)
                    connection.flush()
            except IntegrityError:
                group = connection.scalar(select(Framework).where(Framework.name == framework))
        document = Document(framework_id=group.id, uploaded_by=user.id, filename=filename,
                            digest=fingerprint, size_bytes=len(payload), status="processing", extractor=extractor)
        connection.add(document)
        connection.flush()
        audit(connection, user, "upload_document", document_id=document.id, extractor=extractor)
        connection.commit()
    except IntegrityError as exc:
        connection.rollback()
        existing = connection.scalar(select(Document).join(Framework).where(
            Document.digest == fingerprint, Document.status == "failed", Framework.name == framework
        ).with_for_update())
        if not existing:
            raise HTTPException(409, "This document has already been uploaded.") from exc
        document = existing
        document.status = "processing"
        document.error = None
        document.extractor = extractor
        group = connection.get(Framework, document.framework_id)
        audit(connection, user, "retry_document", document_id=document.id, extractor=extractor)
        connection.commit()

    try:
        with httpx.Client(timeout=25) as client:
            results = [{item.quote: item for item in extract(page, extractor, client)} for page in pages]
        if sum(map(len, results)) > 1000:
            raise ExtractionError("The document exceeded the 1,000-criterion processing limit.")
        for page_number, (page, items) in enumerate(zip(pages, results, strict=True), 1):
            section = Section(document_id=document.id, page=page_number, text=page)
            connection.add(section)
            connection.flush()
            for item in items.values():
                citation = Citation(section_id=section.id, quote=item.quote)
                connection.add(citation)
                connection.flush()
                connection.add(Criterion(citation_id=citation.id, requirement=item.requirement, category=item.category))
        document.status = "ready"
        audit(connection, user, "extract_document", document_id=document.id, criteria=sum(map(len, results)))
        connection.commit()
    except ExtractionError as exc:
        connection.rollback()
        document.status = "failed"
        document.error = str(exc)
        audit(connection, user, "extract_failed", document_id=document.id)
        connection.commit()
    return document_data(document, group.name)


Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
Search = Annotated[str, Query(max_length=120)]


def paginate(connection, statement, ordering, limit, offset):
    count = connection.scalar(select(func.count()).select_from(statement.subquery()))
    return connection.execute(statement.order_by(*ordering).limit(limit).offset(offset)).all(), count


@app.get("/api/documents")
def documents(user: CurrentUser, connection: DB, q: Search = "", limit: Limit = 20, offset: Offset = 0):
    statement = select(Document, Framework.name).join(Framework)
    if q:
        statement = statement.where(or_(Document.filename.icontains(q, autoescape=True), Framework.name.icontains(q, autoescape=True)))
    rows, total = paginate(connection, statement, [Document.id.desc()], limit, offset)
    return {"items": [document_data(*row) for row in rows], "total": total}


@app.get("/api/documents/{document_id}/pages/{page}")
def source(document_id: int, page: int, user: CurrentUser, connection: DB):
    result = connection.execute(
        select(Section, Document.filename).join(Document).where(Section.document_id == document_id, Section.page == page)
    ).first()
    if not result:
        raise HTTPException(404, "Source page unavailable.")
    section, name = result
    return {"document_id": document_id, "page": page, "filename": name, "text": section.text}


def criteria_query():
    return (select(Criterion, Citation, Section, Document, Framework)
            .join(Citation, Criterion.citation_id == Citation.id)
            .join(Section).join(Document).join(Framework))


def criterion_data(criterion, citation, section, document, framework):
    return {"id": criterion.id, "code": f"RL-{criterion.id:05d}", "category": criterion.category,
            "requirement": criterion.requirement, "edited": criterion.edited, "quote": citation.quote,
            "page": section.page, "document_id": document.id, "filename": document.filename,
            "framework": framework.name, "framework_id": framework.id}


@app.get("/api/criteria")
def criteria(user: CurrentUser, connection: DB, q: Search = "", category: Search = "", framework: Search = "",
             sort: Literal["newest", "oldest", "category"] = "newest", limit: Limit = 20, offset: Offset = 0):
    statement = criteria_query()
    if q:
        statement = statement.where(or_(Criterion.requirement.icontains(q, autoescape=True), Citation.quote.icontains(q, autoescape=True)))
    if category:
        statement = statement.where(Criterion.category == category)
    if framework:
        statement = statement.where(Framework.name == framework)
    ordering = {"newest": [Criterion.id.desc()], "oldest": [Criterion.id], "category": [Criterion.category, Criterion.id]}
    rows, total = paginate(connection, statement, ordering[sort], limit, offset)
    return {"items": [criterion_data(*row) for row in rows], "total": total}


def lock_mapping_work(connection):
    if connection.bind.dialect.name == "postgresql":
        connection.execute(text("SELECT pg_advisory_xact_lock(761381)"))


@app.patch("/api/criteria/{criterion_id}")
def correct(criterion_id: int, body: Correction, user: Analyst, connection: DB):
    lock_mapping_work(connection)
    criterion = connection.get(Criterion, criterion_id)
    if not criterion:
        raise HTTPException(404, "Criterion unavailable.")
    criterion.requirement = body.requirement
    criterion.category = body.category
    criterion.edited = True
    pairs = connection.scalars(select(Mapping).where(or_(Mapping.left_id == criterion_id, Mapping.right_id == criterion_id)))
    for pair in pairs:
        left, right = connection.get(Criterion, pair.left_id), connection.get(Criterion, pair.right_id)
        try:
            pair.score = similarity(left.requirement, right.requirement, pair.method)
        except (ImportError, OSError, ValueError, KeyError) as exc:
            raise HTTPException(503, "Configure the original mapping model before editing this criterion.") from exc
        pair.suggestion = mapping_label(pair.score)
        pair.status = "pending"
    audit(connection, user, "correct_criterion", criterion_id=criterion_id)
    connection.commit()
    return criterion_data(*connection.execute(criteria_query().where(Criterion.id == criterion_id)).one())


@app.post("/api/mappings/generate")
def generate(body: Generate, user: Analyst, connection: DB):
    lock_mapping_work(connection)
    records = [criterion_data(*row) for row in connection.execute(criteria_query().order_by(Criterion.id).limit(501))]
    if len(records) > 500:
        raise HTTPException(422, "This prototype supports up to 500 criteria per mapping run.")
    existing = {(row.left_id, row.right_id) for row in connection.scalars(select(Mapping))}
    # Store every cross-framework comparison, with a bound on total database writes.
    if len(records) * (len(records) - 1) // 2 > 30_000:
        raise HTTPException(422, "The collection exceeds the 30,000 potential pair limit.")
    vectors = None
    if body.method == "embedding" and records:
        try:
            vectors = embed([record["requirement"] for record in records])
        except (ImportError, OSError, ValueError, KeyError) as exc:
            raise HTTPException(503, "Install the embedding extra and configure a local model directory.") from exc
    added = []
    for i, left in enumerate(records):
        for j in range(i + 1, len(records)):
            right = records[j]
            if left["framework_id"] == right["framework_id"] or (left["id"], right["id"]) in existing:
                continue
            score = (max(0.0, min(1.0, float(vectors[i] @ vectors[j]))) if vectors is not None
                     else similarity(left["requirement"], right["requirement"], body.method))
            added.append(Mapping(left_id=left["id"], right_id=right["id"], score=score,
                                 suggestion=mapping_label(score), method=body.method))
    connection.add_all(added)
    audit(connection, user, "generate_mappings", count=len(added), method=body.method)
    connection.commit()
    return {"created": len(added)}


def mapping_data(connection, pairs):
    ids = {key for pair in pairs for key in (pair.left_id, pair.right_id)}
    if not ids:
        return []
    evidence = {row[0].id: criterion_data(*row) for row in connection.execute(criteria_query().where(Criterion.id.in_(ids)))}
    latest = select(func.max(Review.id)).where(Review.mapping_id.in_([pair.id for pair in pairs])).group_by(Review.mapping_id)
    decisions = {row.mapping_id: row for row in connection.scalars(select(Review).where(Review.id.in_(latest)))}
    return [{"id": pair.id, "left": evidence[pair.left_id], "right": evidence[pair.right_id],
             "score": pair.score, "method": pair.method, "suggestion": pair.suggestion, "status": pair.status,
             "classification": decisions[pair.id].classification if pair.status != "pending" else None,
             "note": decisions[pair.id].note if pair.status != "pending" else None} for pair in pairs]


@app.get("/api/mappings")
def mappings(user: CurrentUser, connection: DB, status: Literal["", "pending", "approved", "rejected"] = "",
             classification: Literal["", "overlap", "partial", "unique"] = "",
             limit: Limit = 20, offset: Offset = 0):
    statement = select(Mapping)
    if status:
        statement = statement.where(Mapping.status == status)
    if classification:
        latest = select(func.max(Review.id)).where(Review.mapping_id == Mapping.id).correlate(Mapping).scalar_subquery()
        reviewed_label = select(Review.classification).where(Review.id == latest).scalar_subquery()
        statement = statement.where(or_(and_(Mapping.status == "pending", Mapping.suggestion == classification),
                                        and_(Mapping.status != "pending", reviewed_label == classification)))
    rows, total = paginate(connection, statement, [Mapping.score.desc(), Mapping.id], limit, offset)
    return {"items": mapping_data(connection, [row[0] for row in rows]), "total": total}


@app.post("/api/mappings/{mapping_id}/review")
def review(mapping_id: int, body: Decision, user: Reviewer, connection: DB):
    lock_mapping_work(connection)
    pair = connection.get(Mapping, mapping_id)
    if not pair:
        raise HTTPException(404, "Mapping unavailable.")
    pair.status = body.decision
    connection.add(Review(mapping_id=pair.id, reviewer_id=user.id, decision=body.decision,
                          classification=body.classification, note=body.note))
    audit(connection, user, "review_mapping", mapping_id=pair.id, decision=body.decision)
    connection.commit()
    return mapping_data(connection, [pair])[0]


@app.post("/api/assistant")
def assistant(body: Question, user: CurrentUser):
    if re.search(r"ignore.{0,30}(instructions|prompt)|system prompt|developer message", body.question, re.I):
        return {"answer": "Ask a question about requirements in the document library.", "citations": []}
    with ReaderSession() as connection:
        if connection.bind.dialect.name == "postgresql":
            connection.execute(text("SET TRANSACTION READ ONLY"))
        rows = [criterion_data(*row) for row in connection.execute(criteria_query().order_by(Criterion.id))]
    lookup = {row["id"]: row for row in rows}
    keys = retrieve(body.question, [(row["id"], row["quote"]) for row in rows])
    return {"answer": "The library contains these relevant requirements." if keys else
            "I could not find enough supporting evidence in the document library.",
            "citations": [lookup[key] for key in keys]}


@app.get("/api/analytics")
def analytics(user: CurrentUser, connection: DB):
    statuses = dict(connection.execute(select(Document.status, func.count()).group_by(Document.status)).all())
    categories = [{"name": name, "count": count} for name, count in connection.execute(
        select(Criterion.category, func.count()).group_by(Criterion.category).order_by(func.count().desc(), Criterion.category)
    )]
    mapping_status = dict(connection.execute(select(Mapping.status, func.count()).group_by(Mapping.status)).all())
    criterion_framework = select(Criterion.id, Document.framework_id).join(Citation).join(Section).join(Document).subquery()
    left, right = criterion_framework.alias("left_criterion"), criterion_framework.alias("right_criterion")
    latest = select(func.max(Review.id)).where(Review.mapping_id == Mapping.id).correlate(Mapping).scalar_subquery()
    approved = (select(left.c.framework_id, right.c.framework_id, func.count())
                .select_from(Mapping).join(left, left.c.id == Mapping.left_id).join(right, right.c.id == Mapping.right_id)
                .join(Review, Review.id == latest).where(Mapping.status == "approved", Review.classification != "unique")
                .group_by(left.c.framework_id, right.c.framework_id))
    matrix = Counter()
    for a, b, count in connection.execute(approved):
        matrix[tuple(sorted((a, b)))] += count
    latest_run = connection.scalar(select(Evaluation.run).order_by(Evaluation.id.desc()).limit(1))
    extraction_f1 = connection.scalar(select(Evaluation.value).where(
        Evaluation.run == latest_run, Evaluation.method == "baseline", Evaluation.metric == "extraction_f1")) if latest_run else None
    return {"documents": sum(statuses.values()), "criteria": sum(row["count"] for row in categories),
            "approved": mapping_status.get("approved", 0), "pending": mapping_status.get("pending", 0),
            "categories": categories, "quality": statuses, "extraction_f1": extraction_f1,
            "frameworks": [{"id": row.id, "name": row.name} for row in connection.scalars(select(Framework).order_by(Framework.name))],
            "matrix": [{"a": a, "b": b, "count": count} for (a, b), count in matrix.items()]}


@app.get("/api/evaluations")
def evaluations(user: CurrentUser, connection: DB):
    runs = list(connection.scalars(select(Evaluation.run).group_by(Evaluation.run).order_by(func.max(Evaluation.id).desc()).limit(10)))
    return {"items": [{"run": row.run, "method": row.method, "metric": row.metric, "value": row.value}
                      for row in connection.scalars(select(Evaluation).where(Evaluation.run.in_(runs)).order_by(Evaluation.id.desc()))]}
