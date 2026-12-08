/** Stable, provider-neutral mission lifecycle for the QA Assistant host. */
export const CONTRACT_VERSION = '1.0';

const phaseStatus = {
  planned: 'Awaiting approval',
  approved: 'Approved · execution not connected',
  rejected: 'Plan rejected'
};
const phaseState = { planned: 'awaiting-approval', approved: 'approved-awaiting-runtime', rejected: 'rejected' };

function event(type, message, metadata = {}) {
  return { id: crypto.randomUUID(), at: new Date().toISOString(), type, message, metadata };
}

function buildPlan(request, target, sourceRefs, resourceSnapshots) {
  const task = request.trim();
  const steps = [
    { id: 'understand', title: 'Understand the target', kind: 'diagnostic', state: target ? 'ready' : 'blocked', detail: target ? `Target: ${target}` : 'Add a target application before planning an application run.' },
    { id: 'load-resources', title: 'Load approved resources', kind: 'resources', state: resourceSnapshots.length ? 'ready' : 'blocked', detail: resourceSnapshots.length ? `${resourceSnapshots.reduce((sum, snapshot) => sum + snapshot.files.length, 0)} source file(s) loaded from ${resourceSnapshots.length} immutable commit snapshot(s).` : 'No skill or QA knowledge source is attached.' },
    { id: 'propose-scope', title: 'Review mission scope', kind: 'human-gate', state: 'awaiting-approval', detail: task },
    { id: 'execute', title: 'Execute approved workflow', kind: 'execution', state: 'not-connected', detail: 'A model/provider runtime and selected execution adapter are not connected to the mission lifecycle yet.' },
    { id: 'report', title: 'Save evidence and report', kind: 'evidence', state: 'not-connected', detail: 'Server-side run and evidence storage are not configured in this host.' }
  ];
  return { contractVersion: CONTRACT_VERSION, createdAt: new Date().toISOString(), summary: task, steps };
}

export function createMission({ id, request, target = '', sourceIds = [], sources = [], sourceSnapshots = [], resourceScope, routing }) {
  if (!id || !request?.trim()) throw new TypeError('A mission needs an ID and a request.');
  if (sourceSnapshots.reduce((sum, snapshot) => sum + snapshot.totalBytes, 0) > 200_000) throw new Error('All selected source snapshots together may not exceed 200 KB per mission.');
  const sourceRefs = sourceIds.map(sourceId => {
    const source = sources.find(item => item.id === sourceId);
    if (!source) return { id: sourceId, status: 'unavailable' };
    const snapshot = sourceSnapshots.find(item => item.sourceId === source.id);
    return { id: source.id, url: source.url, ref: source.ref, kind: source.kind, recordedAt: new Date().toISOString(), resolvedCommitSha: snapshot?.commitSha ?? null, catalogVersion: snapshot?.catalogVersion ?? null, status: snapshot ? 'loaded' : source.checked ? 'reachable' : 'unchecked' };
  });
  const createdAt = new Date().toISOString();
  const mission = {
    contractVersion: CONTRACT_VERSION,
    id,
    createdAt,
    updatedAt: createdAt,
    request: request.trim(),
    target,
    sourceIds: [...sourceIds],
    sourceRefs,
    resources: structuredClone(sourceSnapshots),
    resourceScope: structuredClone(resourceScope ?? { mode: 'all', sourceIds: [] }),
    routing: structuredClone(routing ?? { mode: 'auto', provider: '', model: '', decision: { status: 'pending', reason: 'No model runtime has been invoked.' } }),
    status: phaseStatus.planned,
    state: phaseState.planned,
    gate: { id: 'scope-review', type: 'plan-approval', status: 'pending', required: true },
    plan: buildPlan(request, target, sourceRefs, sourceSnapshots),
    events: [event('mission-created', 'Mission plan prepared; no test execution started.', { contractVersion: CONTRACT_VERSION }), event('source-refs-recorded', `${sourceRefs.length} configured repository reference(s) recorded for this mission.`, { sourceRefs })]
  };
  return mission;
}

export function decideMissionGate(mission, decision, note = '') {
  if (!mission || mission.gate?.status !== 'pending') throw new Error('This mission has no pending approval gate.');
  if (!['approve', 'reject'].includes(decision)) throw new TypeError('Decision must be approve or reject.');
  const next = structuredClone(mission);
  const at = new Date().toISOString();
  next.updatedAt = at;
  next.gate = { ...next.gate, status: decision === 'approve' ? 'approved' : 'rejected', decidedAt: at, note: note.trim() };
  next.status = decision === 'approve' ? phaseStatus.approved : phaseStatus.rejected;
  next.state = decision === 'approve' ? phaseState.approved : phaseState.rejected;
  next.events.unshift(event(decision === 'approve' ? 'gate-approved' : 'gate-rejected', decision === 'approve' ? 'Human approved the mission scope.' : 'Human rejected the mission scope.', { gateId: next.gate.id, note: note.trim() }));
  return next;
}
