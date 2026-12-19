-- ==============================================================================
-- NEXUS SEED DATA: 003_seed_data.sql
-- ==============================================================================

-- 1. Insert Departments
INSERT INTO departments (id, name, description) VALUES
('d1111111-1111-1111-1111-111111111111', 'Executive Leadership', 'Corporate strategy and capital allocation'),
('d2222222-2222-2222-2222-222222222222', 'Product & Design', 'Product management, user research, and UX architecture'),
('d3333333-3333-3333-3333-333333333333', 'Engineering & Architecture', 'Distributed systems, infrastructure, and security'),
('d4444444-4444-4444-4444-444444444444', 'Operations & Partnerships', 'Strategic alliances, legal compliance, and operations'),
('d5555555-5555-5555-5555-555555555555', 'Research & Machine Intelligence', 'Algorithmic intelligence, vector retrieval, and LLM reasoning')
ON CONFLICT (id) DO NOTHING;

-- 2. Insert Teams
INSERT INTO teams (id, department_id, name) VALUES
('e1111111-1111-1111-1111-111111111111', 'd3333333-3333-3333-3333-333333333333', 'Core Infrastructure & Sync'),
('e2222222-2222-2222-2222-222222222222', 'd3333333-3333-3333-3333-333333333333', 'Security & SecOps'),
('e3333333-3333-3333-3333-333333333333', 'd2222222-2222-2222-2222-222222222222', 'Core Platform Product'),
('e4444444-4444-4444-4444-444444444444', 'd4444444-4444-4444-4444-444444444444', 'Strategic Alliances')
ON CONFLICT (id) DO NOTHING;

-- 3. Insert Knowledge Categories
INSERT INTO knowledge_categories (id, name, slug, description) VALUES
('c1111111-1111-1111-1111-111111111111', 'Engineering & Architecture', 'engineering', 'Technical specifications and invariants'),
('c2222222-2222-2222-2222-222222222222', 'Security & Compliance', 'security', 'SOC2 policies and zero-trust guidelines'),
('c3333333-3333-3333-3333-333333333333', 'Product Specs', 'product', 'Feature definitions and telemetry schemas'),
('c4444444-4444-4444-4444-444444444444', 'Operations & Culture', 'operations', 'Remote-first collaboration SOPs')
ON CONFLICT (id) DO NOTHING;
