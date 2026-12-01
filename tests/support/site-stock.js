// Work can only be recorded up to what the site has received (server.js stockRuleError / client workShort).
// Scripted cycles that are not about materials use these helpers to put the project's budget materials on site
// first; tests/t15*.js cover the real path (request → approval → issue → engineer's receipt → work).
const move = (projectId, r, frac) => ({ itemId: r.itemId, qty: Number(r.qty) * frac, from: 'SUP', to: 'P:' + projectId, kind: 'site', ref: 'TEST-SITE', cost: 0, at: new Date().toISOString() });
const materials = project => (project?.budget?.res || []).filter(r => r.cat === 'material' && r.itemId && !r.excluded && Number(r.qty) > 0);

// Local preview (browser storage): written to the stored snapshot, then the page is reloaded to pick it up.
// The wait lets the app finish its own pending save first, so it cannot overwrite the change.
async function deliverLocal(page, projectId, frac = 1) {
  await page.waitForTimeout(1700);
  const n = await page.evaluate(([projectId, frac]) => {
    const s = JSON.parse(localStorage.getItem('npi-local-v1')); const p = s.projects[projectId]; let n = 0;
    for (const r of (p?.budget?.res || [])) {
      if (r.cat !== 'material' || !r.itemId || r.excluded || !(Number(r.qty) > 0)) continue;
      const id = 'tst-' + projectId + '-' + r.id;
      s.moves[id] = { id, itemId: r.itemId, qty: Number(r.qty) * frac, from: 'SUP', to: 'P:' + projectId, kind: 'site', ref: 'TEST-SITE', cost: 0, at: new Date().toISOString() };
      n++;
    }
    localStorage.setItem('npi-local-v1', JSON.stringify(s));
    return n;
  }, [projectId, frac]);
  await page.reload(); await page.waitForTimeout(300);
  return n;
}

// Real server: written straight to the test database (pages pick it up on their next load).
async function deliverServer(databaseUrl, project, frac = 1) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    for (const r of materials(project)) {
      await pool.query(
        "INSERT INTO npi_records(collection,id,data) VALUES('moves',$1,$2::jsonb) ON CONFLICT(collection,id) DO UPDATE SET data=EXCLUDED.data",
        ['tst-' + project.id + '-' + r.id, JSON.stringify(move(project.id, r, frac))],
      );
    }
  } finally { await pool.end(); }
  return materials(project).length;
}
module.exports = { deliverLocal, deliverServer };
