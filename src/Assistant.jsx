import React,{useEffect,useRef,useState} from 'react';
import {Activity,ArrowUp,FileText,Globe,Mic,MessageSquare,Paperclip,Plus,Search,Trash2,Volume2,X} from 'lucide-react';
import {api} from './lib/api.js';
import {supabase} from './lib/supabase.js';

const BUCKET='mentoratplus-files';
const MAX_FILE=8*1024*1024;
const ACCEPTED=new Set(['pdf','doc','docx','txt','md','rtf','ppt','pptx','xls','xlsx','csv','png','jpg','jpeg','webp','gif']);
const extension=name=>(name.split('.').pop()||'').toLowerCase();
const MIME={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',rtf:'application/rtf',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
const uniqueId=()=>String(Date.now())+'-'+Math.random().toString(36).slice(2,10);
const friendlyError=e=>e?.message||'Une erreur est survenue. Réessayez.';

export default function Assistant(){
 const [conversations,setConversations]=useState([]);
 const [conversationId,setConversationId]=useState('');
 const [messages,setMessages]=useState([]);
 const [input,setInput]=useState('');
 const [files,setFiles]=useState([]);
 const [webSearch,setWebSearch]=useState(false);
 const [busy,setBusy]=useState(false);
 const [listening,setListening]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const bottomRef=useRef(null);
 const fileRef=useRef(null);
 const recognitionRef=useRef(null);

 async function refreshConversations(){
  try{const rows=await api('/api/assistant/conversations','GET');setConversations(Array.isArray(rows)?rows:[]);}
  catch(e){setError(friendlyError(e));}
 }
 useEffect(()=>{refreshConversations();return()=>{try{recognitionRef.current?.stop()}catch{}}},[]);
 useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages,busy]);
 async function openConversation(id){
  if(busy)return;
  setError('');setNotice('');
  try{
   const row=await api('/api/assistant/conversations/'+id,'GET');
   setConversationId(id);setMessages(row.messages||[]);setFiles([]);setInput('');
  }catch(e){setError(friendlyError(e));}
 }
 function newConversation(){
  if(busy)return;
  setConversationId('');setMessages([]);setFiles([]);setInput('');setError('');setNotice('');
 }
 async function deleteConversation(event,id){
  event.stopPropagation();
  if(busy||!window.confirm('Supprimer cette conversation et ses fichiers joints ?'))return;
  setError('');
  try{
   await api('/api/assistant/conversations/'+id,'DELETE');
   setConversations(items=>items.filter(item=>item.id!==id));
   if(conversationId===id)newConversation();
   setNotice('Conversation supprimée.');
  }catch(e){setError(friendlyError(e));}
 }
 function addFiles(event){
  const incoming=Array.from(event.target.files||[]);
  event.target.value='';
  if(!incoming.length)return;
  setError('');
  const next=[...files];
  for(const file of incoming){
   const ext=extension(file.name);
   if(!ACCEPTED.has(ext)){setError('Format non pris en charge : '+file.name);continue;}
   if(file.size>MAX_FILE){setError(file.name+' dépasse la limite de 8 Mo.');continue;}
   if(next.length>=3){setError('Vous pouvez joindre trois fichiers au maximum par message.');break;}
   if(next.some(existing=>existing.name===file.name&&existing.size===file.size))continue;
   next.push(file);
  }
  setFiles(next);
 }
 function startVoice(){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){setError('La saisie vocale n’est pas disponible dans ce navigateur. Utilisez le clavier ou un navigateur compatible.');return;}
  if(listening){try{recognitionRef.current?.stop()}catch{}return;}
  const recognition=new Recognition();
  recognition.lang='fr-FR';recognition.continuous=false;recognition.interimResults=false;
  recognition.onresult=event=>{
   const transcript=event.results?.[0]?.[0]?.transcript||'';
   if(transcript)setInput(value=>value+(value.trim()?' ':'')+transcript);
  };
  recognition.onerror=()=>{setListening(false);setError('La reconnaissance vocale a échoué. Vérifiez les autorisations du microphone.');};
  recognition.onend=()=>setListening(false);
  recognitionRef.current=recognition;setListening(true);setError('');
  try{recognition.start()}catch{setListening(false);setError('Impossible de démarrer le microphone.');}
 }
 function speak(text){
  if(!('speechSynthesis' in window)){setError('La lecture vocale n’est pas disponible dans ce navigateur.');return;}
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang='fr-FR';utterance.rate=1;
  window.speechSynthesis.speak(utterance);
 }
 async function send(event){
  event?.preventDefault();
  const prompt=input.trim();
  if((!prompt&&!files.length)||busy)return;
  setBusy(true);setError('');setNotice('');
  const uploaded=[];
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser();
   if(userError||!user)throw new Error('Connectez-vous pour utiliser Mentora.');
   const attachments=[];
   for(const file of files){
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)||('document.'+extension(file.name));
    const path=user.id+'/chat/'+uniqueId()+'/'+safeName;
    const mime=file.type||MIME[extension(file.name)]||'application/octet-stream';
    const {error:uploadError}=await supabase.storage.from(BUCKET).upload(path,file,{contentType:mime,upsert:false});
    if(uploadError)throw new Error('Impossible d’envoyer '+file.name+' : '+uploadError.message);
    uploaded.push(path);attachments.push({path,name:file.name,mimeType:mime});
   }
   const response=await api('/api/assistant/chat','POST',{
    conversationId:conversationId||null,
    content:prompt||'Analyse les fichiers joints et explique-moi leur contenu.',
    attachments,
    webSearch
   });
   setConversationId(response.conversationId);
   setMessages(previous=>[...previous,response.userMessage,response.assistantMessage]);
   setInput('');setFiles([]);setWebSearch(false);
   await refreshConversations();
  }catch(e){
   if(uploaded.length)await supabase.storage.from(BUCKET).remove(uploaded).catch(()=>{});
   setError(friendlyError(e));
  }finally{setBusy(false);}
 }
 const suggestions=[
  ['Expliquer un sujet','Explique-moi un concept difficile avec des exemples.'],
  ['Faire une recherche','Compare les informations récentes sur un sujet.'],
  ['Analyser un document','Résume ce document et relève les points importants.'],
  ['M’aider à créer','Aide-moi à construire un plan détaillé pour mon projet.']
 ];
 return <section className="assistant-workspace" aria-label="Assistant Mentora">
  <aside className="assistant-history">
   <button className="assistant-new" onClick={newConversation} disabled={busy}><Plus size={17}/> Nouvelle conversation</button>
   <div className="assistant-history-title">HISTORIQUE</div>
   <div className="assistant-history-list">
    {conversations.map(item=><div key={item.id} className={'assistant-history-item '+(conversationId===item.id?'selected':'')}>
     <button onClick={()=>openConversation(item.id)} disabled={busy}><MessageSquare size={16}/><span>{item.title||'Nouvelle conversation'}</span></button>
     <button className="assistant-delete" onClick={event=>deleteConversation(event,item.id)} aria-label="Supprimer la conversation" disabled={busy}><Trash2 size={14}/></button>
    </div>)}
    {!conversations.length&&<p className="assistant-history-empty">Vos conversations apparaîtront ici.</p>}
   </div>
   <div className="assistant-history-foot"><span className="assistant-status-dot"/> Historique privé · Votre compte</div>
  </aside>
  <div className="assistant-chat">
   <div className="assistant-chat-top">
    <div><span className="assistant-avatar"><Activity size={18}/></span><div><b>Mentora</b><small>Assistant IA de Mentoratplus</small></div></div>
    <span className="assistant-online">Disponible</span>
   </div>
   {error&&<div className="assistant-alert" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fermer"><X size={15}/></button></div>}
   {notice&&<div className="assistant-notice" role="status">{notice}</div>}
   <div className="assistant-messages">
    {!messages.length?<div className="assistant-welcome">
     <span className="assistant-welcome-icon"><Activity size={28}/></span>
     <span className="learn-kicker">MENTORA · VOTRE ASSISTANT IA</span>
     <h2>Que souhaitez-vous<br/>accomplir aujourd’hui ?</h2>
     <p>Posez une question, explorez une idée, rédigez un texte ou joignez un document à analyser.</p>
     <div className="assistant-suggestions">{suggestions.map(([label,text])=><button key={label} onClick={()=>setInput(text)} disabled={busy}><b>{label}</b><span>{text}</span></button>)}</div>
    </div>:<div className="assistant-thread">
     {messages.map((message,index)=><article className={'assistant-message '+(message.role==='assistant'?'from-assistant':'from-user')} key={String(index)+'-'+message.role}>
      {message.role==='assistant'&&<span className="assistant-message-avatar"><Activity size={15}/></span>}
      <div className="assistant-message-body">
       <div className="assistant-message-author">{message.role==='assistant'?'Mentora':'Vous'} <small>{message.role==='assistant'?'Assistant':'Message'}</small></div>
       {message.content&&<div className="assistant-message-text">{message.content}</div>}
       {message.attachments?.length>0&&<div className="assistant-message-files">{message.attachments.map((file,i)=><span key={i}><FileText size={14}/>{file.name}</span>)}</div>}
       {message.citations?.length>0&&<div className="assistant-citations"><b><Globe size={13}/> Sources consultées</b>{message.citations.map((source,i)=><a key={i} href={source.url} target="_blank" rel="noreferrer">{source.title||source.url}</a>)}</div>}
       {message.role==='assistant'&&message.content&&<button className="assistant-speak" onClick={()=>speak(message.content)} aria-label="Lire la réponse à voix haute"><Volume2 size={15}/> Écouter</button>}
      </div>
     </article>)}
     {busy&&<div className="assistant-thinking"><span/><span/><span/> Mentora réfléchit…</div>}
    </div>}
    <div ref={bottomRef}/>
   </div>
   <form className="assistant-composer" onSubmit={send}>
    {files.length>0&&<div className="assistant-file-list">{files.map((file,index)=><span key={file.name+'-'+index}><FileText size={14}/>{file.name}<button type="button" onClick={()=>setFiles(current=>current.filter((_,i)=>i!==index))} aria-label={'Retirer '+file.name}><X size={13}/></button></span>)}</div>}
    <textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}} placeholder="Écrivez votre message à Mentora…" rows={2} maxLength={8000} disabled={busy} aria-label="Votre message"/>
    <div className="assistant-composer-actions">
     <div className="assistant-tools">
      <button type="button" className="assistant-tool" onClick={()=>fileRef.current?.click()} disabled={busy}><Paperclip size={17}/> Joindre</button>
      <input ref={fileRef} type="file" multiple accept=".pdf,.doc,.docx,.txt,.md,.rtf,.ppt,.pptx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp,.gif" onChange={addFiles} hidden/>
      <label className="assistant-research"><input type="checkbox" checked={webSearch} onChange={e=>setWebSearch(e.target.checked)} disabled={busy}/><Search size={15}/> Recherche web</label>
      <button type="button" className={'assistant-tool '+(listening?'active':'')} onClick={startVoice} disabled={busy}><Mic size={16}/>{listening?'Écoute…':'Voix'}</button>
     </div>
     <button type="submit" className="assistant-send" disabled={busy||(!input.trim()&&!files.length)} aria-label="Envoyer le message">{busy?<Activity size={18}/>:<ArrowUp size={19}/>}</button>
    </div>
    <p className="assistant-disclaimer">Mentora peut commettre des erreurs. Vérifiez les informations importantes et les sources. Fichiers : 8 Mo maximum chacun, 3 par message.</p>
   </form>
  </div>
 </section>;
}
