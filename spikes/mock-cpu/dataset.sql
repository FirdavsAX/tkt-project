-- A mock with 80 questions: 48 multiple choice and 4 matching sets of 8. Texts have realistic length.
-- Needs the migrations and the seed. Everything belongs to users named 'spike'.
INSERT INTO users (display_name) VALUES ('spike');

INSERT INTO topics (module_id, title, position)
SELECT (SELECT id FROM modules ORDER BY position, id LIMIT 1), 'Spike topic ' || n, n
FROM generate_series(1, 8) n;

INSERT INTO question_sets (module_id, instruction, options)
SELECT
  (SELECT id FROM modules ORDER BY position, id LIMIT 1),
  'Spike set ' || s || '. ' || repeat('Match each example with the term it shows. ', 3),
  (SELECT jsonb_agg(jsonb_build_object('key', chr(64 + o), 'text', 'Term ' || o || ' with a short explanation'))
   FROM generate_series(1, 9) o)
FROM generate_series(1, 4) s;

INSERT INTO questions (type, module_id, set_id, set_position)
SELECT 'multiple_choice'::question_type, (SELECT id FROM modules ORDER BY position, id LIMIT 1), NULL::uuid, 0
FROM generate_series(1, 48)
UNION ALL
SELECT 'matching', s.module_id, s.id, n
FROM question_sets s CROSS JOIN generate_series(0, 7) n
WHERE s.instruction LIKE 'Spike set %';

INSERT INTO question_versions (
  question_id, version_number, topic_id, difficulty, instruction, prompt, options,
  correct_option_key, explanation, is_original, content_hash, published_at
)
SELECT
  q.id, 1,
  (SELECT id FROM topics WHERE title = 'Spike topic ' || (1 + q.n % 8)),
  (ARRAY['easy', 'medium', 'hard'])[1 + q.n % 3]::difficulty,
  s.instruction,
  'Question ' || q.n || '. ' || repeat('What is the teacher doing in this part of the lesson? ', 3),
  coalesce(s.options, (
    SELECT jsonb_agg(jsonb_build_object('key', chr(64 + o), 'text', 'Answer ' || o || ', written as a full sentence.'))
    FROM generate_series(1, 4) o
  )),
  'B', repeat('The teacher checks understanding before moving on. ', 6), true, 'spike-' || q.n, now()
FROM (SELECT *, row_number() OVER (ORDER BY set_id NULLS FIRST, set_position, id) AS n FROM questions) q
LEFT JOIN question_sets s ON s.id = q.set_id;

UPDATE questions q SET status = 'published', published_version_id = v.id
FROM question_versions v WHERE v.question_id = q.id;

INSERT INTO assessments (kind, module_id)
SELECT 'mock', id FROM modules ORDER BY position, id LIMIT 1;

INSERT INTO assessment_versions (
  assessment_id, version_number, title, question_count, time_limit_minutes, pass_score
)
SELECT id, 1, 'Spike mock', 80, 80, 45 FROM assessments;

INSERT INTO assessment_version_questions (assessment_version_id, question_id, position)
SELECT (SELECT id FROM assessment_versions), question_id,
  row_number() OVER (ORDER BY substring(content_hash FROM 7)::int) - 1
FROM question_versions;

UPDATE assessment_versions SET published_at = now();
UPDATE assessments a SET status = 'published', published_version_id = v.id
FROM assessment_versions v WHERE v.assessment_id = a.id;

INSERT INTO products (name) VALUES ('Spike product');
INSERT INTO product_modules SELECT p.id, a.module_id FROM products p, assessments a;
