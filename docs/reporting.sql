-- Status counts for ingestion monitoring
SELECT status, COUNT(*) AS documents
FROM documents
GROUP BY status
ORDER BY status;

-- Requirement distribution by framework and category
SELECT f.name AS framework, c.category, COUNT(*) AS criteria
FROM criteria c
JOIN source_citations sc ON sc.id = c.citation_id
JOIN document_sections s ON s.id = sc.section_id
JOIN documents d ON d.id = s.document_id
JOIN frameworks f ON f.id = d.framework_id
GROUP BY f.name, c.category
ORDER BY f.name, criteria DESC, c.category;

-- Current approved overlap by framework pair
WITH criterion_framework AS (
  SELECT c.id, d.framework_id
  FROM criteria c
  JOIN source_citations sc ON sc.id = c.citation_id
  JOIN document_sections s ON s.id = sc.section_id
  JOIN documents d ON d.id = s.document_id
), current_decision AS (
  SELECT DISTINCT ON (mapping_id) mapping_id, classification
  FROM review_decisions
  ORDER BY mapping_id, id DESC
), pairs AS (
  SELECT LEAST(a.framework_id, b.framework_id) AS framework_left,
         GREATEST(a.framework_id, b.framework_id) AS framework_right
  FROM mappings m
  JOIN current_decision r ON r.mapping_id = m.id
  JOIN criterion_framework a ON a.id = m.left_id
  JOIN criterion_framework b ON b.id = m.right_id
  WHERE m.status = 'approved' AND r.classification IN ('overlap', 'partial')
)
SELECT a.name AS framework_left, b.name AS framework_right, COUNT(*) AS approved_pairs
FROM pairs p
JOIN frameworks a ON a.id = p.framework_left
JOIN frameworks b ON b.id = p.framework_right
GROUP BY a.name, b.name
ORDER BY a.name, b.name;
