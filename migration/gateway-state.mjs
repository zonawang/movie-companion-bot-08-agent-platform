export class GatewayAgentState {
  constructor(store, now = () => Date.now()) {
    this.db = store.db; this.now = now;
    this.db.exec('CREATE TABLE IF NOT EXISTS managed_agent_state (actor TEXT PRIMARY KEY, session_id TEXT, messages TEXT NOT NULL, updated INTEGER NOT NULL)');
    this.purge();
    this.purgeTimer=setInterval(()=>{try{this.purge();}catch{}},60000);this.purgeTimer.unref();
  }
  purge(){this.db.prepare('DELETE FROM managed_agent_state WHERE updated<?').run(this.now()-30*60000);}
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
  clear(actor) { this.db.prepare('DELETE FROM managed_agent_state WHERE actor=?').run(actor); }
  close(){clearInterval(this.purgeTimer);}
}
