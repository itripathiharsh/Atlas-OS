import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  LayoutGrid,
  Link2,
  Loader2,
  Play,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FLOW_NODE_META,
  FlowEdge,
  FlowNode,
  FlowNodeType,
} from '../../services/flowService';

interface FlowCanvasBuilderProps {
  workflowName: string;
  initialNodes: FlowNode[];
  initialEdges: FlowEdge[];
  canEdit: boolean;
  canPublish: boolean;
  busy: boolean;
  onSaveDraft: (nodes: FlowNode[], edges: FlowEdge[]) => Promise<void>;
  onValidate: (nodes: FlowNode[], edges: FlowEdge[]) => Promise<string[]>;
  onPublish: (nodes: FlowNode[], edges: FlowEdge[]) => Promise<void>;
  onRunTest?: () => void;
}

const NODE_TYPES = Object.keys(FLOW_NODE_META) as FlowNodeType[];
const NODE_W = 190;
const NODE_H = 68;
const OPERATORS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'not_contains', 'in', 'not_in', 'exists', 'before', 'after'];

export const FlowCanvasBuilder: React.FC<FlowCanvasBuilderProps> = ({
  workflowName,
  initialNodes,
  initialEdges,
  canEdit,
  canPublish,
  busy,
  onSaveDraft,
  onValidate,
  onPublish,
  onRunTest,
}) => {
  const [nodes, setNodes] = useState<FlowNode[]>(initialNodes);
  const [edges, setEdges] = useState<FlowEdge[]>(initialEdges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialNodes[0]?.id || null);
  const [connectFrom, setConnectFrom] = useState<{ nodeId: string; label?: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [previewMode, setPreviewMode] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[] | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedNodeId) || null, [nodes, selectedNodeId]);

  const addNode = (type: FlowNodeType) => {
    if (!canEdit) return;
    const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const offset = (nodes.length % 5) * 32;
    const next: FlowNode = {
      id,
      type,
      label: FLOW_NODE_META[type].label,
      x: 120 + offset + Math.min(480, nodes.length * 40),
      y: 120 + offset,
      config: structuredClone(FLOW_NODE_META[type].defaultConfig),
    };
    setNodes((prev) => [...prev, next]);
    setSelectedNodeId(id);
    setValidationErrors(null);
  };

  const deleteNode = (id: string) => {
    if (!canEdit) return;
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);
    if (connectFrom?.nodeId === id) setConnectFrom(null);
  };

  const updateNode = (id: string, patch: Partial<FlowNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const updateNodeConfig = (id: string, cfgPatch: Record<string, any>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, config: { ...(n.config || {}), ...cfgPatch } } : n)));
  };

  const handlePointerDownNode = (e: React.PointerEvent, node: FlowNode) => {
    if (!canEdit || previewMode) {
      setSelectedNodeId(node.id);
      return;
    }
    e.stopPropagation();
    setSelectedNodeId(node.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { id: node.id, startX: e.clientX, startY: e.clientY, origX: node.x, origY: node.y };
  };

  const handlePointerMoveNode = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const nx = Math.max(16, Math.round((d.origX + (e.clientX - d.startX) / zoom) / 10) * 10);
    const ny = Math.max(16, Math.round((d.origY + (e.clientY - d.startY) / zoom) / 10) * 10);
    setNodes((prev) => prev.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)));
  };

  const handlePointerUpNode = () => {
    dragRef.current = null;
  };

  const completeConnection = (targetId: string) => {
    if (!connectFrom || connectFrom.nodeId === targetId) {
      setConnectFrom(null);
      return;
    }
    const exists = edges.some((e) => e.from === connectFrom.nodeId && e.to === targetId && (e.label || '') === (connectFrom.label || ''));
    if (!exists) {
      setEdges((prev) => [
        ...prev,
        { id: `e_${Date.now().toString(36)}`, from: connectFrom.nodeId, to: targetId, ...(connectFrom.label ? { label: connectFrom.label } : {}) },
      ]);
    }
    setConnectFrom(null);
    setValidationErrors(null);
  };

  const autoLayout = () => {
    setNodes((prev) => prev.map((n, idx) => ({ ...n, x: 60 + (idx % 4) * 240, y: 80 + Math.floor(idx / 4) * 140 })));
  };

  const runValidate = async () => {
    const errs = await onValidate(nodes, edges);
    setValidationErrors(errs);
  };

  const handlePublish = async () => {
    const errs = await onValidate(nodes, edges);
    setValidationErrors(errs);
    if (errs.length > 0) return;
    await onPublish(nodes, edges);
  };

  // Compute SVG canvas size
  const canvasW = Math.max(1100, ...nodes.map((n) => n.x + NODE_W + 140));
  const canvasH = Math.max(500, ...nodes.map((n) => n.y + NODE_H + 140));

  // Condition editor helpers
  const condObj = selectedNode?.config?.condition || { logic: 'AND', rules: [] };
  const condRules: Array<{ field: string; operator: string; value: string }> = Array.isArray(condObj.rules) ? condObj.rules : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Builder Toolbar */}
      <div
        className="atlas-card"
        style={{
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.9rem' }}>{workflowName}</strong>
          <span className="badge badge-outline" style={{ fontSize: '0.67rem' }}>{nodes.length} nodes · {edges.length} edges</span>
          {previewMode && <span className="badge badge-yellow" style={{ fontSize: '0.66rem' }}>Preview mode</span>}
          {connectFrom && (
            <span className="badge badge-warning" style={{ fontSize: '0.68rem', gap: 4 }}>
              <Link2 size={11} /> Click target node to connect{connectFrom.label ? ` (${connectFrom.label})` : ''}
              <button type="button" onClick={() => setConnectFrom(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}>
                <X size={11} />
              </button>
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}><ZoomOut size={13} /></button>
          <span className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-ghost btn-sm" title="Zoom in" onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(1))))}><ZoomIn size={13} /></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={autoLayout}><LayoutGrid size={13} /> Tidy</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewMode((p) => !p)}><Eye size={13} /> {previewMode ? 'Edit' : 'Preview'}</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void runValidate()}><ShieldCheck size={13} /> Validate</button>
          {canEdit && !previewMode && (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void onSaveDraft(nodes, edges)}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Draft
            </button>
          )}
          {canPublish && !previewMode && (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handlePublish()}>
              <Rocket size={13} /> Publish
            </button>
          )}
          {onRunTest && (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onRunTest}>
              <Play size={13} /> Run
            </button>
          )}
        </div>
      </div>

      {/* Validation Banner */}
      {validationErrors !== null && (
        <div role="status" className={`list-row ${validationErrors.length ? 'tone-danger' : ''}`}>
          <span className={`tone-icon ${validationErrors.length ? 'danger' : 'teal'}`}>
            {validationErrors.length ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
          </span>
          <div className="list-row-main" style={{ fontSize: '0.78rem', whiteSpace: 'normal' }}>
            {validationErrors.length === 0 ? 'Workflow graph passed all server-side validation checks.' : validationErrors.join(' · ')}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setValidationErrors(null)}><X size={12} /></button>
        </div>
      )}

      {/* 3-pane visual designer: Palette | Canvas | Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: previewMode ? '1fr' : '195px minmax(0, 1fr) 280px', gap: 10, minHeight: 540 }}>
        {/* Left Node Palette (13 node types) */}
        {!previewMode && (
          <aside className="atlas-card" style={{ padding: 10, overflowY: 'auto', maxHeight: 620, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 2 }}>
              NODE PALETTE (13)
            </div>
            {NODE_TYPES.map((t) => {
              const m = FLOW_NODE_META[t];
              return (
                <button
                  key={t}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => addNode(t)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: canEdit ? 'pointer' : 'not-allowed',
                    fontSize: '0.76rem',
                  }}
                >
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: m.color, flexShrink: 0 }} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, lineHeight: 1.2 }}>{m.label}</div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{m.short}</div>
                  </span>
                  <Plus size={11} color="var(--text-muted)" />
                </button>
              );
            })}
          </aside>
        )}

        {/* Center Drag-and-Drop SVG + Node Canvas */}
        <div
          ref={canvasRef}
          className="atlas-card"
          style={{
            overflow: 'auto',
            maxHeight: 620,
            position: 'relative',
            backgroundImage: 'radial-gradient(color-mix(in oklab, var(--text-primary) 16%, transparent) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <div
            style={{
              width: canvasW,
              height: canvasH,
              position: 'relative',
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG Edges Layer */}
            <svg
              width={canvasW}
              height={canvasH}
              style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
            >
              <defs>
                <marker id="flow-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--kesar-500)" />
                </marker>
              </defs>
              {edges.map((edge) => {
                const src = nodes.find((n) => n.id === edge.from);
                const dst = nodes.find((n) => n.id === edge.to);
                if (!src || !dst) return null;
                const x1 = src.x + NODE_W;
                const y1 = src.y + NODE_H / 2;
                const x2 = dst.x;
                const y2 = dst.y + NODE_H / 2;
                const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
                const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                return (
                  <g key={edge.id}>
                    <path d={d} stroke="var(--kesar-500)" strokeOpacity={0.78} strokeWidth={2} fill="none" markerEnd="url(#flow-arrow)" />
                    {edge.label && (
                      <g>
                        <rect x={mx - 24} y={my - 10} width={48} height={18} rx={9} fill="var(--surface-card)" stroke="var(--border-subtle)" />
                        <text x={mx} y={my + 3} fontSize={10} fill="var(--text-primary)" textAnchor="middle" fontWeight={600}>
                          {edge.label}
                        </text>
                      </g>
                    )}
                    {canEdit && !previewMode && (
                      <circle
                        cx={mx}
                        cy={my + (edge.label ? 15 : 0)}
                        r={7}
                        fill="var(--surface-card)"
                        stroke="#ef4444"
                        style={{ cursor: 'pointer', pointerEvents: 'all' }}
                        onClick={() => setEdges((prev) => prev.filter((e) => e.id !== edge.id))}
                      >
                        <title>Click to remove edge</title>
                      </circle>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Interactive Nodes Layer */}
            {nodes.map((node) => {
              const meta = FLOW_NODE_META[node.type] || FLOW_NODE_META.approval;
              const isSelected = node.id === selectedNodeId;
              const isBranching = node.type === 'condition' || node.type === 'if_else';
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handlePointerDownNode(e, node)}
                  onPointerMove={handlePointerMoveNode}
                  onPointerUp={handlePointerUpNode}
                  onClick={() => {
                    if (connectFrom) completeConnection(node.id);
                    else setSelectedNodeId(node.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                    width: NODE_W,
                    minHeight: NODE_H,
                    borderRadius: 12,
                    background: 'var(--surface-card)',
                    border: `2px solid ${isSelected ? meta.color : connectFrom && connectFrom.nodeId !== node.id ? 'var(--kesar-500)' : 'var(--border-subtle)'}`,
                    boxShadow: isSelected ? `0 8px 24px color-mix(in oklab, ${meta.color} 28%, transparent)` : '0 4px 12px rgba(0,0,0,0.12)',
                    padding: '9px 11px',
                    cursor: previewMode ? 'pointer' : 'grab',
                    userSelect: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: '0.62rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: meta.color }}>
                      {meta.label}
                    </span>
                    <span style={{ width: 7, height: 7, borderRadius: 99, background: meta.color }} />
                  </div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 650, lineHeight: 1.25, color: 'var(--text-primary)' }}>
                    {node.label}
                  </div>
                  {canEdit && !previewMode && node.type !== 'end' && (
                    <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                      {isBranching ? (
                        <>
                          <button type="button" className="badge badge-success" style={{ fontSize: '0.6rem', cursor: 'pointer', border: 'none' }} onClick={(e) => { e.stopPropagation(); setConnectFrom({ nodeId: node.id, label: 'true' }); }}>
                            <ArrowRight size={9} /> true
                          </button>
                          <button type="button" className="badge badge-outline" style={{ fontSize: '0.6rem', cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); setConnectFrom({ nodeId: node.id, label: 'false' }); }}>
                            <ArrowRight size={9} /> false
                          </button>
                        </>
                      ) : (
                        <button type="button" className="badge badge-outline" style={{ fontSize: '0.6rem', cursor: 'pointer', gap: 3 }} onClick={(e) => { e.stopPropagation(); setConnectFrom({ nodeId: node.id }); }}>
                          <Link2 size={9} /> Connect
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Node Properties Inspector */}
        {!previewMode && (
          <aside className="atlas-card" style={{ padding: 12, overflowY: 'auto', maxHeight: 620, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              NODE PROPERTIES
            </div>
            {!selectedNode ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Select any node on the canvas to configure its properties.</div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge badge-outline" style={{ borderColor: FLOW_NODE_META[selectedNode.type].color, color: FLOW_NODE_META[selectedNode.type].color }}>
                    {FLOW_NODE_META[selectedNode.type].label}
                  </span>
                  {canEdit && (
                    <button type="button" className="icon-btn" title="Delete node" aria-label="Delete node" onClick={() => deleteNode(selectedNode.id)}>
                      <Trash2 size={13} color="#ef4444" />
                    </button>
                  )}
                </div>

                <label className="atlas-field">
                  <span className="atlas-label">Node label</span>
                  <input className="atlas-input" disabled={!canEdit} value={selectedNode.label} onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })} />
                </label>

                {selectedNode.type === 'approval' && (
                  <>
                    <label className="atlas-field">
                      <span className="atlas-label">Approver type</span>
                      <select className="atlas-input" disabled={!canEdit} value={selectedNode.config.approver_type || 'reporting_manager'} onChange={(e) => updateNodeConfig(selectedNode.id, { approver_type: e.target.value })}>
                        <option value="reporting_manager">Reporting Manager</option>
                        <option value="department_head">Department Head</option>
                        <option value="hr">HR</option>
                        <option value="finance">Finance</option>
                        <option value="role">Specific Role</option>
                        <option value="specific_user">Specific User</option>
                      </select>
                    </label>
                    {selectedNode.config.approver_type === 'role' && (
                      <label className="atlas-field">
                        <span className="atlas-label">Role code</span>
                        <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.approver_role_code || ''} placeholder="e.g. manager, hr, admin" onChange={(e) => updateNodeConfig(selectedNode.id, { approver_role_code: e.target.value })} />
                      </label>
                    )}
                    <label className="atlas-field">
                      <span className="atlas-label">Deadline SLA (hours)</span>
                      <input type="number" min={1} className="atlas-input" disabled={!canEdit} value={selectedNode.config.sla_hours ?? 48} onChange={(e) => updateNodeConfig(selectedNode.id, { sla_hours: Number(e.target.value) })} />
                    </label>
                  </>
                )}

                {(selectedNode.type === 'condition' || selectedNode.type === 'if_else') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label className="atlas-field">
                      <span className="atlas-label">Combinator</span>
                      <select className="atlas-input" disabled={!canEdit} value={condObj.logic || 'AND'} onChange={(e) => updateNodeConfig(selectedNode.id, { condition: { ...condObj, logic: e.target.value, rules: condRules } })}>
                        <option value="AND">Match ALL rules (AND)</option>
                        <option value="OR">Match ANY rule (OR)</option>
                      </select>
                    </label>
                    {condRules.map((rule, ri) => (
                      <div key={ri} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <input className="atlas-input" placeholder="field (e.g. amount, days)" disabled={!canEdit} value={rule.field} onChange={(e) => {
                          const next = condRules.map((r, i) => (i === ri ? { ...r, field: e.target.value } : r));
                          updateNodeConfig(selectedNode.id, { condition: { ...condObj, rules: next } });
                        }} />
                        <select className="atlas-input" disabled={!canEdit} value={rule.operator} onChange={(e) => {
                          const next = condRules.map((r, i) => (i === ri ? { ...r, operator: e.target.value } : r));
                          updateNodeConfig(selectedNode.id, { condition: { ...condObj, rules: next } });
                        }}>
                          {OPERATORS.map((op) => <option key={op} value={op}>{op}</option>)}
                        </select>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <input className="atlas-input" placeholder="value" disabled={!canEdit} value={String(rule.value ?? '')} onChange={(e) => {
                            const next = condRules.map((r, i) => (i === ri ? { ...r, value: e.target.value } : r));
                            updateNodeConfig(selectedNode.id, { condition: { ...condObj, rules: next } });
                          }} />
                          {canEdit && (
                            <button type="button" className="icon-btn" onClick={() => updateNodeConfig(selectedNode.id, { condition: { ...condObj, rules: condRules.filter((_, i) => i !== ri) } })}>
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {canEdit && (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => updateNodeConfig(selectedNode.id, { condition: { logic: condObj.logic || 'AND', rules: [...condRules, { field: 'days', operator: 'gt', value: '5' }] } })}>
                        <Plus size={12} /> Add condition rule
                      </button>
                    )}
                  </div>
                )}

                {selectedNode.type === 'notification' && (
                  <>
                    <label className="atlas-field">
                      <span className="atlas-label">Recipient</span>
                      <select className="atlas-input" disabled={!canEdit} value={selectedNode.config.recipient || 'initiator'} onChange={(e) => updateNodeConfig(selectedNode.id, { recipient: e.target.value })}>
                        <option value="initiator">Workflow Initiator</option>
                        <option value="role">Role</option>
                      </select>
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Message title</span>
                      <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.title || ''} onChange={(e) => updateNodeConfig(selectedNode.id, { title: e.target.value })} />
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Channel</span>
                      <select className="atlas-input" disabled={!canEdit} value={selectedNode.config.channel || 'in_app'} onChange={(e) => updateNodeConfig(selectedNode.id, { channel: e.target.value })}>
                        <option value="in_app">In-app Notification</option>
                        <option value="email">Email (configured provider)</option>
                      </select>
                    </label>
                  </>
                )}

                {selectedNode.type === 'task_assignment' && (
                  <>
                    <label className="atlas-field">
                      <span className="atlas-label">Task title</span>
                      <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.title || ''} onChange={(e) => updateNodeConfig(selectedNode.id, { title: e.target.value })} />
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Assignee role</span>
                      <select className="atlas-input" disabled={!canEdit} value={selectedNode.config.assignee_role || 'hr'} onChange={(e) => updateNodeConfig(selectedNode.id, { assignee_role: e.target.value })}>
                        <option value="hr">HR</option>
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                      </select>
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Due in (days)</span>
                      <input type="number" min={1} className="atlas-input" disabled={!canEdit} value={selectedNode.config.due_days ?? 3} onChange={(e) => updateNodeConfig(selectedNode.id, { due_days: Number(e.target.value) })} />
                    </label>
                  </>
                )}

                {selectedNode.type === 'delay' && (
                  <label className="atlas-field">
                    <span className="atlas-label">Wait duration (minutes)</span>
                    <input type="number" min={1} className="atlas-input" disabled={!canEdit} value={selectedNode.config.delay_minutes ?? 60} onChange={(e) => updateNodeConfig(selectedNode.id, { delay_minutes: Number(e.target.value) })} />
                  </label>
                )}

                {selectedNode.type === 'update_record' && (
                  <>
                    <label className="atlas-field">
                      <span className="atlas-label">Field name</span>
                      <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.field || ''} onChange={(e) => updateNodeConfig(selectedNode.id, { field: e.target.value })} />
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Target value</span>
                      <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.value || ''} onChange={(e) => updateNodeConfig(selectedNode.id, { value: e.target.value })} />
                    </label>
                  </>
                )}

                {selectedNode.type === 'webhook' && (
                  <>
                    <label className="atlas-field">
                      <span className="atlas-label">Target URL (HTTP/HTTPS)</span>
                      <input className="atlas-input" disabled={!canEdit} value={selectedNode.config.url || ''} onChange={(e) => updateNodeConfig(selectedNode.id, { url: e.target.value })} />
                    </label>
                    <label style={{ fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={!canEdit} checked={Boolean(selectedNode.config.simulate_failure)} onChange={(e) => updateNodeConfig(selectedNode.id, { simulate_failure: e.target.checked })} />
                      Simulate HTTP 503 failure (for retry test)
                    </label>
                  </>
                )}

                {selectedNode.type === 'escalation' && (
                  <label className="atlas-field">
                    <span className="atlas-label">Escalate to role</span>
                    <select className="atlas-input" disabled={!canEdit} value={selectedNode.config.escalate_to_role || 'admin'} onChange={(e) => updateNodeConfig(selectedNode.id, { escalate_to_role: e.target.value })}>
                      <option value="admin">Admin</option>
                      <option value="hr">HR</option>
                      <option value="ceo">CEO</option>
                    </select>
                  </label>
                )}

                {selectedNode.type === 'start' && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Check size={12} color="#10b981" /> Entry point of the workflow. Connect its output to your first step.
                  </div>
                )}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
