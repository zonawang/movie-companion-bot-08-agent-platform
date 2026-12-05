import { BaseSessionService } from '@google/adk';

// Delay every append until tool selection is known. Private turns are discarded as a whole,
// including final model text that could paraphrase private tool results.
export class BufferedSessionService extends BaseSessionService {
  constructor({session,upstream}) {super();this.session=structuredClone(session);this.original=structuredClone(session);this.upstream=upstream;this.pending=[];}
  async getSession({appName,userId,sessionId}) {
    if(appName!==this.session.appName || userId!==this.session.userId || sessionId!==this.session.id)return undefined;
    return this.session;
  }
  async createSession(){throw new Error('buffer_session_already_created');}
  async appendEvent({session,event}) {
    const appended=await super.appendEvent({session,event});
    this.session=session;
    if(!event.partial)this.pending.push(structuredClone(appended));
    return appended;
  }
  async commit({privateTurn=false}={}) {
    if(privateTurn){this.pending=[];return false;}
    for(const event of this.pending)await this.upstream.appendEvent({session:this.original,event});
    this.pending=[];return true;
  }
}
