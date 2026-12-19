import os

from psycopg import sql

from models import engine


def configure_roles():
    with engine.begin() as connection:
        cursor = connection.connection.driver_connection.cursor()
        for role, variable in (("reglens_app", "APP_DB_PASSWORD"), ("reglens_reader", "ASSISTANT_DB_PASSWORD")):
            password = os.environ[variable]
            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
            action = sql.SQL("ALTER ROLE") if cursor.fetchone() else sql.SQL("CREATE ROLE")
            cursor.execute(sql.SQL("{} {} LOGIN PASSWORD {}").format(action, sql.Identifier(role), sql.Literal(password)))
        cursor.execute("ALTER ROLE reglens_reader SET default_transaction_read_only = on")
        cursor.execute("GRANT USAGE ON SCHEMA public TO reglens_app, reglens_reader")
        cursor.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO reglens_app")
        cursor.execute("REVOKE ALL ON alembic_version FROM reglens_app")
        cursor.execute("REVOKE UPDATE, DELETE ON audit_logs, review_decisions FROM reglens_app")
        cursor.execute("GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO reglens_app")
        cursor.execute("GRANT SELECT ON criteria, source_citations, document_sections, documents, frameworks TO reglens_reader")


if __name__ == "__main__":
    configure_roles()
