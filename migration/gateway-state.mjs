export class GatewayAgentState {
  constructor(store, now = () => Date.now()) {
    this.db = store.db; this.now = now;
    this.db.exec('CREATE TABLE IF NOT EXISTS managed_agent_state (actor TEXT PRIMARY KEY, session_id TEXT, messages TEXT NOT NULL, updated INTEGER NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS managed_session_cleanup (actor TEXT NOT NULL, session_id TEXT NOT NULL, queued_at INTEGER NOT NULL, PRIMARY KEY(actor,session_id))');
    this.purge();
    this.purgeTimer=setInterval(()=>{try{this.purge();}catch{}},60000);this.purgeTimer.unref();
  }
  purge(){
    const expired=this.now()-30*60000;
    // Queue first: a crash can cause an idempotent retry, never a lost deletion.
    this.db.prepare('INSERT OR IGNORE INTO managed_session_cleanup SELECT actor,session_id,? FROM managed_agent_state WHERE updated<? AND session_id IS NOT NULL').run(this.now(),expired);
    this.db.prepare('DELETE FROM managed_agent_state WHERE updated<?').run(expired);
  }
  read(actor) {
    const row = this.db.prepare('SELECT * FROM managed_agent_state WHERE actor=?').get(actor);
    if (!row || this.now()-row.updated > 30*60000) {if(row)this.clear(actor);return { messages:[], sessionId:null };}
    return { messages:JSON.parse(row.messages), sessionId:row.session_id };
  }
  append(actor, text) {
    this.purge();
    const state = this.read(actor); state.messages = [...state.messages, text].slice(-20);
    this.write(actor,state); return state;
  }
  write(actor, state) { this.db.prepare('INSERT INTO managed_agent_state(actor,session_id,messages,updated) VALUES(?,?,?,?) ON CONFLICT(actor) DO UPDATE SET session_id=excluded.session_id,messages=excluded.messages,updated=excluded.updated').run(actor,state.sessionId || null,JSON.stringify(state.messages),this.now()); }
  clear(actor) {
    this.db.prepare('INSERT OR IGNORE INTO managed_session_cleanup SELECT actor,session_id,? FROM managed_agent_state WHERE actor=? AND session_id IS NOT NULL').run(this.now(),actor);
    this.db.prepare('DELETE FROM managed_agent_state WHERE actor=?').run(actor);
  }
  pendingCleanup(actor) { return actor ? this.db.prepare('SELECT * FROM managed_session_cleanup WHERE actor=? ORDER BY queued_at LIMIT 10').all(actor) : this.db.prepare('SELECT * FROM managed_session_cleanup ORDER BY queued_at LIMIT 10').all(); }
  finishCleanup(actor,sessionId) { this.db.prepare('DELETE FROM managed_session_cleanup WHERE actor=? AND session_id=?').run(actor,sessionId); }
  close(){clearInterval(this.purgeTimer);}
}
