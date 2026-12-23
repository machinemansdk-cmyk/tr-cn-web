// Fail closed. This check never deploys or changes remote resources.
export function checkCandidate(config, production, verifiedDatabaseId) {
  const db = config.d1_databases;
  const id = db?.[0]?.database_id;
  const valid = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const prodIds = (production.d1_databases ?? []).map(d => String(d.database_id).toLowerCase());
  const checks = {
    isolatedWorker: config.name === 'tr-cn-rc12-isolated' && config.name !== production.name,
    isolatedDatabase: valid && !id.startsWith('00000000-') && !prodIds.includes(id.toLowerCase()) && db.length === 1 && db[0].binding === 'DB' && db[0].database_name === 'tr-cn-rc12-isolated',
    verifiedDatabase: valid && typeof verifiedDatabaseId === 'string' && id.toLowerCase() === verifiedDatabaseId.toLowerCase(),
    researchDisabled: config.vars?.RESEARCH_ENABLED === 'false',
    privateCandidate: config.workers_dev === false && config.preview_urls === false && !config.routes?.length && !config.route,
  };
  return {state: Object.values(checks).every(Boolean) ? 'PREFLIGHT_PASS' : 'HOLD', checks};
}
