'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHandlers, threadId, CHAT_COLLECTION } = require('../alliance-friend-chat-api.cjs');

function mockProjects() {
  const players = new Map([
    ['alice', { displayName: '愛麗絲', friends: ['bob'] }],
    ['bob', { displayName: '波波', friends: ['alice'] }],
    ['outsider', { displayName: '陌生人', friends: [] }]
  ]);
  const docs = new Map(), messages = new Map();
  let messageCounter = 0, writes = 0;
  const playersDb = { collection(name) {
    assert.equal(name, 'users');
    return { doc(uid) { return { async get() {
      return { exists: players.has(uid), data: () => players.get(uid) };
    } }; } };
  } };
  function ref(id) {
    return {
      id,
      async get() { return { exists: docs.has(id), data: () => docs.get(id) }; },
      collection(name) {
        assert.equal(name, 'messages');
        return {
          doc() {
            const itemId = 'msg-' + (++messageCounter);
            return { id: itemId, parentId: id, message: true };
          },
          where(field,op,value){assert.equal(field,'sentAt');return {orderBy:(_field,direction)=>({limit:n=>({get:async()=>({docs:(messages.get(id)||[]).filter(d=>op==='>='?d.data().sentAt>=value:d.data().sentAt<=value).sort((a,b)=>b.data().sentAt-a.data().sentAt).slice(0,n)})})})};},
          orderBy(field, direction) {
            assert.equal(field, 'sentAt'); assert.equal(direction, 'desc');
            return { limit(n) { return { async get() {
              return { docs: (messages.get(id) || []).slice().sort((a, b) => b.data().sentAt - a.data().sentAt).slice(0, n) };
            } }; } };
          }
        };
      }
    };
  }
  const bdDb = {
    collection(name) {
      assert.equal(name, CHAT_COLLECTION);
      return {
        doc: ref,
        where(field, condition, value) {
          assert.equal(field, 'memberUids'); assert.equal(condition, 'array-contains');
          return { limit(n) { return { async get() {
            return { docs: [...docs].filter(([, data]) => data.memberUids.includes(value))
              .slice(0, n).map(([id, data]) => ({ id, data: () => data })) };
          } }; } };
        }
      };
    },
    async runTransaction(fn) {
      return fn({
        get: r => r.get(),
        set(r, change, options) {
          writes++;
          const existing = docs.get(r.id) || {};
          docs.set(r.id, options?.merge ? { ...existing, ...change } : change);
        },
        create(r, data) {
          const list = messages.get(r.parentId) || [];
          list.push({ id: r.id, data: () => data });
          messages.set(r.parentId, list);
        }
      });
    }
  };
  return { players, docs, messages, get writes(){return writes;},
    projects: role => role === 'A' ? {
      auth: { async verifyIdToken(token) {
        if (token === 'invalid') throw Error('expired');
        return { uid: token, aud: 'question-learning', iss: 'https://securetoken.google.com/question-learning' };
      } }, db: playersDb
    } : { db: bdDb }
  };
}
async function request(handler, uid, body = {}) {
  const output = {};
  const req = {
    get(key) { assert.equal(key, 'authorization'); return uid ? 'Bearer ' + uid : ''; },
    body
  };
  const res = {
    set(key, value) { output.headers ||= {}; output.headers[key] = value; return this; },
    status(status) { output.status = status; return this; },
    json(json) { output.data = json; return this; }
  };
  await handler(req, res);
  return output;
}
test('conversation IDs are private, symmetric and unique without exposing participant UIDs', () => {
  const a = threadId('alice', 'bob');
  assert.equal(a, threadId('bob', 'alice'));
  assert.equal(a.length, 64);
  assert.notEqual(a, threadId('alice', 'outsider'));
  assert.doesNotMatch(a, /alice|bob/);
  assert.throws(() => threadId('alice', 'alice'));
});
test('both users must mutually appear in Firebase A friends before BD private data is accessible', async () => {
  const context = mockProjects();
  const h = createHandlers({ projects: context.projects, now: () => 10_000, cooldowns: new Map() });
  assert.equal((await request(h.send, 'outsider', { peerUid: 'alice', text: '陌生人' })).status, 403);
  assert.equal((await request(h.thread, 'outsider', { peerUid: 'alice' })).status, 403);
  assert.equal((await request(h.send, '', { peerUid: 'bob', text: 'test' })).status, 401);
  assert.equal((await request(h.send, 'invalid', { peerUid: 'bob', text: 'test' })).status, 401);
  context.players.get('bob').friends = [];
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: '只單向好友' })).status, 403);
});
test('one friend sends, recipient sees unread, opening and marking read clears only the right thread', async () => {
  const context = mockProjects();
  let clock = 10000;
  const h = createHandlers({ projects: context.projects, now: () => clock, cooldowns: new Map() });
  const sent = await request(h.send, 'alice', { peerUid: 'bob', text: '<script>alert(1)</script>' });
  assert.equal(sent.data.ok, true);
  assert.equal(sent.data.message.text, '<script>alert(1)</script>');
  const bobInbox = await request(h.inbox, 'bob');
  assert.equal(bobInbox.data.unread, 1);
  assert.equal(bobInbox.data.conversations[0].peerUid, 'alice');
  const aliceInbox = await request(h.inbox, 'alice');
  assert.equal(aliceInbox.data.unread, 0);
  const bobThread = await request(h.thread, 'bob', { peerUid: 'alice' });
  assert.equal(bobThread.data.messages.length, 1);
  assert.equal(bobThread.data.messages[0].senderUid, 'alice');
  assert.equal((await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: 'wrong' })).data.cleared, false);
  assert.equal((await request(h.inbox, 'bob')).data.unread, 1);
  assert.equal((await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: bobThread.data.lastMessageId })).data.cleared, true);
  assert.equal((await request(h.inbox, 'bob')).data.unread, 0);
  clock += 2000;
  await request(h.send, 'alice', { peerUid: 'bob', text: '第二則' });
  assert.equal((await request(h.inbox, 'bob')).data.unread, 1);
  assert.equal((await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: bobThread.data.lastMessageId })).data.cleared, false,
    'stale client read must never discard a new incoming message');
});
test('revoking friendship also hides already-written BD chat previews and unread counts', async () => {
  const context = mockProjects();
  const h = createHandlers({ projects: context.projects, now: () => 10000, cooldowns: new Map() });
  await request(h.send, 'alice', { peerUid: 'bob', text: '不能外洩的內容' });
  assert.equal((await request(h.inbox, 'bob')).data.unread, 1);
  context.players.get('alice').friends = [];
  assert.equal((await request(h.inbox, 'bob')).data.unread, 0);
  assert.deepEqual((await request(h.inbox, 'bob')).data.conversations, []);
  assert.equal((await request(h.thread, 'bob', { peerUid: 'alice' })).status, 403);
});

test('message length, send cooldown and account isolation are enforced by server', async () => {
  const context = mockProjects();
  let clock = 3000;
  const h = createHandlers({ projects: context.projects, now: () => clock, cooldowns: new Map() });
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: ' ' })).status, 400);
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: 'x'.repeat(401) })).status, 400);
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: 'a' })).data.ok, true);
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: 'b' })).status, 429);
  clock += 1600;
  assert.equal((await request(h.send, 'alice', { peerUid: 'bob', text: 'c' })).data.ok, true);
  const outsiderInbox = await request(h.inbox, 'outsider');
  assert.equal(outsiderInbox.data.unread, 0);
  assert.deepEqual(outsiderInbox.data.conversations, []);
});
test('UI uses safe textContent and lights navigation only for private friend messages', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../public/cultivation/alliance-friend-chat.js'), 'utf8');
  const legacy = fs.readFileSync(path.join(__dirname, '../public/main-legacy.js'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '../public/main.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../public/styles/alliance-chat.css'), 'utf8');
  assert.match(ui, /text\.textContent = item\.text/);
  assert.match(ui, /alliance-chat-nav-unread', total > 0/);
  assert.match(ui, /alliance-global-unread', state\.globalUnread/);
  assert.doesNotMatch(ui, /alliance-chat-nav-unread', state\.globalUnread/);
  assert.match(ui, /alliance-chat-seen:|xiuxian-global-chat-seen:/);
  assert.match(ui, /request\('read', \{ peerUid, lastMessageId: state\.lastMessageId \}\)/);
  assert.match(ui, /state\.uid !== uid|uid !== currentUid\(\)/);
  assert.match(legacy, /unread\.dataset\.friendChatUnread = d\.id/); // selector uses DOM attr, no inline user scripts
  assert.match(legacy, /alliance-chat-nav-unread/);
  assert.match(legacy, /alliance-global-unread/);
  assert.match(main, /cultivation\/alliance-friend-chat\.js/);
  assert.match(server, /registerFriendChatApi\(app\)/);
  assert.match(css, /@media\(max-width:600px\)/);
});


test('unchanged read acknowledgements do not write again, and inbox exposes the message revision', async () => {
  const context = mockProjects();
  const h = createHandlers({ projects: context.projects, now: () => 10000, cooldowns: new Map() });
  const sent = await request(h.send, 'alice', { peerUid: 'bob', text: '節省已讀寫入' });
  const id = sent.data.message.id;
  assert.equal((await request(h.inbox, 'bob')).data.conversations[0].lastMessageId, id);
  await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: id });
  const before = context.writes;
  assert.equal((await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: id })).data.cleared, true);
  assert.equal(context.writes, before);
  context.players.get('alice').friends = [];
  assert.equal((await request(h.read, 'bob', { peerUid: 'alice', lastMessageId: id })).status, 403);
});

test('private chat hints follow committed message and actual unread changes only',async()=>{
  const context=mockProjects(),seen=[];
  const h=createHandlers({projects:context.projects,now:()=>10000,cooldowns:new Map(),publish:(uid,channel)=>{
    assert.ok(context.messages.get(threadId('alice','bob'))?.length>0);
    seen.push([uid,channel]);
  }});
  assert.equal((await request(h.send,'outsider',{peerUid:'alice',text:'bad'})).status,403);
  assert.deepEqual(seen,[]);
  const sent=await request(h.send,'alice',{peerUid:'bob',text:'hello'});
  assert.deepEqual(seen,[['alice','friend-chat'],['bob','friend-chat']]);
  const id=sent.data.message.id;
  await request(h.read,'bob',{peerUid:'alice',lastMessageId:'wrong'});
  assert.equal(seen.length,2);
  await request(h.read,'bob',{peerUid:'alice',lastMessageId:id});
  assert.deepEqual(seen.at(-1),['bob','friend-chat']);assert.equal(seen.length,3);
  await request(h.read,'bob',{peerUid:'alice',lastMessageId:id});
  assert.equal(seen.length,3);
});

test('thread cursor returns only boundary and newer messages; revoked friendship still rejects',async()=>{
 const m=mockProjects(),id=threadId('alice','bob');let time=100000;
 const handlers=createHandlers({projects:m.projects,now:()=>time,cooldowns:new Map()});
 for(let i=0;i<4;i++){time+=2000;await request(handlers.send,'alice',{peerUid:'bob',text:'訊息'+i});}
 const full=(await request(handlers.thread,'bob',{peerUid:'alice'})).data;
 const anchor=full.messages[2];const delta=(await request(handlers.thread,'bob',{peerUid:'alice',cursor:{id:anchor.id,sentAt:anchor.sentAt}})).data;
 assert.equal(delta.incremental,true);assert.equal(delta.messages.length,2);
 const older=(await request(handlers.thread,'bob',{peerUid:'alice',before:anchor.sentAt})).data;assert.equal(older.older,true);assert.equal(older.messages.length,3);
 m.players.get('alice').friends=[];assert.equal((await request(handlers.thread,'bob',{peerUid:'alice',cursor:anchor})).status,403);
});
