const $=s=>document.querySelector(s);
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const attrEsc=s=>String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;');
const onlyDigits=s=>String(s||'').replace(/\D+/g,'');

const SUPABASE_URL='https://kiwerhmorqisetbjthqx.supabase.co';
const SUPABASE_KEY='sb_publishable_zJ5WjlD_V1Zfyj795CcS-g_H896CqLL';
const OWNER_UID='cecbc4bd-4457-4d9d-8526-3e09305fdeec'; // Troque pelo UID do novo owner no Supabase Auth
const sb=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY)||null;

let state={
  mode:'auth', // 'auth' | 'owner' | 'company' | 'client' | 'hub'
  page:'home',
  clientTab:'servicos',
  authTab:'login', // 'login' | 'signup' | 'forgot'
  signupRole:'company',
  sessionUser:null,
  userRole:null,
  companies:[],
  publicCompanies:[],
  subscriptions:[],
  company:null,
  services:[],
  team:[],
  products:[],
  bookings:[],
  myBookings:[],
  busy:false,
  editingId:null,
  searchQuery:'',
  bookingFilter:'Todos',
  selectedSlot:''
};

let toastTimer,devClicks=0,devClickTimer;
function notify(msg,type='success'){
  const t=$('#toast');if(!t)return;
  t.className='toast '+type+' show';
  t.textContent=msg;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'),3200);
}
function togglePass(id,btn){
  const el=$('#'+id);if(!el)return;
  const isPwd=el.type==='password';
  el.type=isPwd?'text':'password';
  if(btn)btn.textContent=isPwd?'🙈':'👁';
}
function setSearch(val){state.searchQuery=val||'';render()}
function setBookingFilter(val){state.bookingFilter=val||'Todos';render()}
function emptyBox(icon,text,btnHtml=''){
  return `<div class="empty-box"><div class="empty-icon">${icon}</div><p>${text}</p>${btnHtml}</div>`;
}
function generateTimeSlots(openT,closeT,stepMin=45){
  const toMin=t=>{const [h,m]=String(t||'08:00').split(':').map(Number);return (h||0)*60+(m||0)};
  const toStr=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  let cur=toMin(openT||'08:00'),end=toMin(closeT||'19:00');
  if(end<=cur){cur=8*60;end=19*60}
  const slots=[];
  while(cur<end){slots.push(toStr(cur));cur+=stepMin}
  return slots;
}
function renderSlotGrid(dateVal){
  const wrap=$('#slotgrid');if(!wrap)return;
  const openT=state.company?.open_time||'08:00';
  const closeT=state.company?.close_time||'19:00';
  const slots=generateTimeSlots(openT,closeT,45);
  const taken=new Set(
    state.bookings
      .filter(b=>b.booking_date===dateVal && !/cancel/i.test(b.status||''))
      .map(b=>String(b.booking_time||'').slice(0,5))
  );
  wrap.innerHTML=slots.map(t=>{
    const busy=taken.has(t);
    const active=state.selectedSlot===t&&!busy?'active':'';
    return `<button type="button" class="slot-btn ${active}" ${busy?'disabled title="Horário ocupado"':''} onclick="selectSlot('${t}')">${t}</button>`;
  }).join('');
}
function selectSlot(t){
  state.selectedSlot=t;
  const inp=$('#btime');if(inp)inp.value=t;
  document.querySelectorAll('.slot-btn').forEach(b=>b.classList.toggle('active',b.textContent===t));
}

function trError(err){
  const msg=String(err?.message||err||'Erro inesperado.');
  if(/Invalid login credentials/i.test(msg))return 'E-mail ou senha inválidos.';
  if(/User already registered/i.test(msg))return 'Este e-mail já está cadastrado.';
  if(/Password should be at least/i.test(msg))return 'A senha deve ter pelo menos 6 caracteres.';
  if(/row-level security/i.test(msg))return 'Sem permissão no banco (verifique as políticas RLS no Supabase).';
  if(/duplicate key/i.test(msg))return 'Este registro já existe (valor duplicado).';
  if(/Email not confirmed/i.test(msg))return 'Confirme seu e-mail antes de entrar.';
  return msg;
}

async function runBusy(btn,fn){
  if(state.busy)return;
  state.busy=true;
  const orig=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Aguarde...'}
  try{await fn()}finally{
    state.busy=false;
    if(btn&&btn.isConnected){btn.disabled=false;btn.textContent=orig}
  }
}

function triggerHiddenDev(){
  devClicks++;clearTimeout(devClickTimer);
  devClickTimer=setTimeout(()=>{devClicks=0},1400);
  if(devClicks>=5){devClicks=0;openOwnerLoginModal()}
}

function openOwnerLoginModal(){
  modal('Acesso do proprietário',`<div class="form-grid"><div class="field full"><label>E-mail</label><input id="owneremail" type="email" autocomplete="username"></div><div class="field full"><label>Senha</label><input id="ownerpass" type="password" autocomplete="current-password"></div></div>`,'loginOwner(this)','Entrar');
}

async function loginOwner(btn){
  await runBusy(btn,async()=>{
    const email=($('#owneremail').value||'').trim();
    const password=$('#ownerpass').value||'';
    if(!sb){notify('Supabase indisponível.');return}
    if(!email||!password){notify('Informe e-mail e senha.');return}
    const {data,error}=await sb.auth.signInWithPassword({email,password});
    if(error){notify(trError(error));return}
    if(data.user.id!==OWNER_UID){
      await sb.auth.signOut();
      notify('Conta não autorizada para o painel geral.');
      return;
    }
    const {data:prof}=await sb.from('profiles').select('role').eq('id',data.user.id).maybeSingle();
    if(prof?.role!=='owner'){
      await sb.auth.signOut();
      notify('Perfil owner não confirmado.');
      return;
    }
    state.sessionUser={id:data.user.id,email:data.user.email};
    state.userRole='owner';
    state.mode='owner';state.page='home';
    closeModal();
    await loadOwnerData();
    render();
    notify('Acesso autenticado.');
  });
}

function slugify(text){
  return String(text||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')
    ||('empresa-'+Date.now().toString(36));
}

async function registerAccount(btn){
  await runBusy(btn,async()=>{
    const isCompany=state.signupRole==='company';
    const email=($('#regemail')?.value||'').trim();
    const password=$('#regpass')?.value||'';
    if(!sb){notify('Supabase indisponível.');return}
    if(!email||password.length<6){notify('Informe e-mail e senha (mínimo 6 caracteres).');return}

    if(isCompany){
      const companyName=($('#regcompany')?.value||'').trim();
      const segment=($('#regsegment')?.value||'').trim()||'Geral';
      const phone=($('#regphone')?.value||'').trim();
      if(!companyName){notify('Informe o nome da empresa.');return}

      const slug=`${slugify(companyName)}-${Math.random().toString(36).slice(2,6)}`;
      const {data,error}=await sb.auth.signUp({
        email,password,
        options:{data:{role:'owner_company',company_name:companyName,segment,phone,slug}}
      });
      if(error){notify(trError(error));return}

      const user=data?.user||null;
      if(!data?.session){
        state.authTab='login';render();
        notify('Empresa cadastrada. Acesse sua conta com e-mail e senha.');
        return;
      }

      state.sessionUser={id:user.id,email:user.email};
      state.userRole='owner_company';
      try{await sb.from('profiles').upsert({id:user.id,role:'owner_company',full_name:companyName},{onConflict:'id'})}catch(_){}

      const {data:cmp,error:cmpErr}=await sb.from('companies').insert({
        name:companyName,slug,segment,phone,owner_id:user.id,status:'Ativa'
      }).select('*').maybeSingle();

      if(cmpErr){
        await loadCompanyByOwner(user.id);
        if(!state.company){
          state.company={
            id:null,name:companyName,slug,segment,phone,
            owner_id:user.id,status:'Ativa',open_time:'08:00',close_time:'19:00'
          };
          state.mode='company';state.page='business';
          render();
          notify('Conta criada! Revise e clique em Salvar na aba Meu negócio.','warn');
          return;
        }
      }else{state.company=cmp||null}

      state.mode='company';state.page='home';
      if(state.company?.id)await loadCompanyModules(state.company.id);
      render();
      notify('Empresa cadastrada com sucesso!');
      return;
    }

    const clientName=($('#regname')?.value||'').trim();
    const phone=($('#regphone')?.value||'').trim();
    if(!clientName){notify('Informe seu nome.');return}

    const {data,error}=await sb.auth.signUp({
      email,password,
      options:{data:{role:'client',full_name:clientName,phone}}
    });
    if(error){notify(trError(error));return}

    const user=data?.user||null;
    if(!data?.session){
      state.authTab='login';render();
      notify('Cadastro criado. Acesse sua conta com e-mail e senha.');
      return;
    }

    state.sessionUser={id:user.id,email:user.email,name:clientName,phone};
    state.userRole='client';
    try{await sb.from('profiles').upsert({id:user.id,role:'client',full_name:clientName},{onConflict:'id'})}catch(_){}

    await loadPublicCompanies();
    await loadMyBookings();
    state.mode='hub';
    render();
    notify('Conta de cliente criada!');
  });
}

async function loginAccount(btn){
  await runBusy(btn,async()=>{
    const email=($('#loginemail').value||'').trim();
    const password=$('#loginpass').value||'';
    if(!sb){notify('Supabase indisponível.');return}
    if(!email||!password){notify('Informe e-mail e senha.');return}
    const {data,error}=await sb.auth.signInWithPassword({email,password});
    if(error){notify(trError(error));return}
    state.sessionUser={
      id:data.user.id,
      email:data.user.email,
      name:data.user.user_metadata?.full_name||'',
      phone:data.user.user_metadata?.phone||''
    };
    if(data.user.id===OWNER_UID){
      state.userRole='owner';state.mode='owner';state.page='home';
      await loadOwnerData();render();return;
    }
    const {data:prof}=await sb.from('profiles').select('role').eq('id',data.user.id).maybeSingle();
    state.userRole=prof?.role||data.user.user_metadata?.role||'owner_company';
    if(state.userRole==='client'){
      await loadPublicCompanies();
      await loadMyBookings();
      state.mode='hub';
      render();return;
    }
    await loadCompanyByOwner(data.user.id);
    if(!state.company){
      state.mode='company';state.page='business';
      notify('Preencha e salve os dados da sua empresa em Meu negócio.','warn');
      render();return;
    }
    state.mode='company';state.page='home';
    await loadCompanyModules(state.company.id);
    render();
  });
}

async function sendPasswordReset(btn){
  await runBusy(btn,async()=>{
    const email=($('#resetemail')?.value||'').trim();
    if(!sb){notify('Supabase indisponível.');return}
    if(!email){notify('Informe seu e-mail.');return}
    const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});
    if(error){notify(trError(error));return}
    notify('Se este e-mail estiver cadastrado, enviaremos o link de recuperação.');
    state.authTab='login';render();
  });
}

async function logout(){
  if(state.sessionUser && !confirm('Deseja sair da sua conta?'))return;
  if(sb)try{await sb.auth.signOut()}catch(_){}
  state.sessionUser=null;state.userRole=null;state.company=null;state.companies=[];
  state.publicCompanies=[];state.subscriptions=[];
  state.services=[];state.team=[];state.products=[];state.bookings=[];state.myBookings=[];
  state.mode='auth';state.page='home';state.authTab='login';
  if(window.location.search.includes('empresa='))history.replaceState({},'',window.location.pathname);
  render();
}

async function loadOwnerData(){
  if(!sb)return;
  const [cmp,sub]=await Promise.all([
    sb.from('companies').select('*').order('created_at',{ascending:false}),
    sb.from('subscriptions').select('*').order('created_at',{ascending:false})
  ]);
  state.companies=cmp.data||[];
  state.subscriptions=sub.data||[];
}

async function loadPublicCompanies(){
  if(!sb)return;
  const {data}=await sb.from('companies').select('*').eq('status','Ativa').order('name',{ascending:true});
  state.publicCompanies=data||[];
}

async function loadCompanyByOwner(userId){
  if(!sb)return;
  const {data}=await sb.from('companies').select('*').eq('owner_id',userId).limit(1).maybeSingle();
  state.company=data||null;
}

async function loadCompanyBySlug(slug){
  if(!sb)return;
  const {data}=await sb.from('companies').select('*').eq('slug',slug).maybeSingle();
  state.company=data||null;
  if(state.company)await loadCompanyModules(state.company.id);
}

async function openCompanyPublic(slug){
  await loadCompanyBySlug(slug);
  if(!state.company){notify('Empresa não encontrada.');return}
  state.clientTab='servicos';
  state.mode='client';
  history.replaceState({},'',`${window.location.pathname}?empresa=${encodeURIComponent(slug)}`);
  render();
}

async function backToHub(){
  await loadPublicCompanies();
  await loadMyBookings();
  state.mode='hub';
  if(window.location.search.includes('empresa='))history.replaceState({},'',window.location.pathname);
  render();
}

async function loadCompanyModules(companyId){
  if(!sb||!companyId)return;
  const [svc,tm,prd,bkg]=await Promise.all([
    sb.from('services').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('team_members').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('products').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('bookings').select('*').eq('company_id',companyId).order('booking_date',{ascending:true}).order('booking_time',{ascending:true})
  ]);
  state.services=svc.data||[];
  state.team=tm.data||[];
  state.products=prd.data||[];
  state.bookings=bkg.data||[];
}

async function loadMyBookings(){
  if(!sb||!state.sessionUser?.id)return;
  const {data,error}=await sb.from('bookings').select('*').eq('client_user_id',state.sessionUser.id).order('booking_date',{ascending:false});
  if(!error)state.myBookings=data||[];
}

async function uploadPhoto(bucket,file,folder){
  if(!file)return '';
  if(!file.type.startsWith('image/')){notify('Arquivo inválido.');return ''}
  if(file.size>5*1024*1024){notify('Imagem acima de 5 MB.');return ''}
  if(!sb||!state.sessionUser){notify('Sessão necessária para upload.');return ''}
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
  const path=`${folder}/${state.sessionUser.id}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`;
  const {error}=await sb.storage.from(bucket).upload(path,file,{upsert:false});
  if(error){notify(trError(error));return ''}
  const {data}=sb.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl||'';
}

function previewFile(input,previewId){
  const file=input?.files?.[0],prev=$('#'+previewId);
  if(!file||!prev)return;
  if(!file.type.startsWith('image/')){notify('Selecione uma imagem.');return}
  prev.src=URL.createObjectURL(file);prev.style.display='block';
}

function authScreen(){
  let formHtml='';
  if(state.authTab==='forgot'){
    formHtml=`<div class="eyebrow">Recuperação</div><h2>Redefinir senha</h2><p>Informe o e-mail da sua conta para receber o link de recuperação.</p><div class="form-grid"><div class="field full"><label>E-mail</label><input id="resetemail" type="email" autocomplete="email"></div></div><button class="btn primary" style="width:100%;margin-top:14px" onclick="sendPasswordReset(this)">Enviar link</button><div class="login-foot"><button class="link-btn" onclick="state.authTab='login';render()">Voltar para entrar</button></div>`;
  }else if(state.authTab==='signup'){
    const isCompany=state.signupRole==='company';
    const signupFields=isCompany
      ?`<div class="field full"><label>Nome da empresa</label><input id="regcompany" type="text" placeholder="Ex.: Barbearia Central"></div><div class="field"><label>Segmento</label><input id="regsegment" type="text" placeholder="Ex.: Barbearia"></div><div class="field"><label>Telefone / WhatsApp</label><input id="regphone" type="tel" placeholder="(92) 99999-9999"></div>`
      :`<div class="field full"><label>Seu nome</label><input id="regname" type="text" placeholder="Ex.: João Silva"></div><div class="field full"><label>Telefone / WhatsApp</label><input id="regphone" type="tel" placeholder="(92) 99999-9999"></div>`;
    formHtml=`<div class="eyebrow">Novo cadastro</div><h2>${isCompany?'Cadastrar empresa':'Cadastrar cliente'}</h2><p>${isCompany?'Crie sua conta e os dados iniciais do seu negócio.':'Crie sua conta de cliente para acessar os serviços.'}</p><div class="role-switch"><button class="${isCompany?'active':''}" onclick="state.signupRole='company';render()">Empresa</button><button class="${!isCompany?'active':''}" onclick="state.signupRole='client';render()">Cliente</button></div><div class="form-grid">${signupFields}<div class="field full"><label>E-mail</label><input id="regemail" type="email" autocomplete="email"></div><div class="field full"><label>Senha (mín. 6 caracteres)</label><div class="pass-wrap"><input id="regpass" type="password" autocomplete="new-password"><button type="button" class="pass-toggle" onclick="togglePass('regpass',this)">👁</button></div></div></div><button class="btn primary" style="width:100%;margin-top:14px" onclick="registerAccount(this)">${isCompany?'Cadastrar empresa':'Criar conta de cliente'}</button>`;
  }else{
    formHtml=`<div class="eyebrow">Acesso</div><h2>Entrar no LIMA HUB</h2><p>Use o e-mail e a senha da sua conta.</p><div class="form-grid"><div class="field full"><label>E-mail</label><input id="loginemail" type="email" autocomplete="username"></div><div class="field full"><label>Senha</label><div class="pass-wrap"><input id="loginpass" type="password" autocomplete="current-password"><button type="button" class="pass-toggle" onclick="togglePass('loginpass',this)">👁</button></div></div></div><div style="text-align:right;margin-top:8px"><button class="link-btn" onclick="state.authTab='forgot';render()">Esqueci minha senha</button></div><button class="btn primary" style="width:100%;margin-top:12px" onclick="loginAccount(this)">Entrar</button><div class="login-foot">Não tem conta? Alterne para <b>Criar conta</b> acima.</div>`;
  }

  $('#app').innerHTML=`<div class="login-screen"><section class="login-visual"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div><div class="eyebrow">Uma plataforma. Vários negócios.</div><h1>Seu negócio em outro <span>nível.</span></h1><p>Cadastre sua empresa ou sua conta de cliente e acesse com e-mail e senha.</p></div><div class="mini hidden-dev-trigger" onclick="triggerHiddenDev()">LIMA HUB • VERSÃO COMPLETA</div></section><section class="login-panel"><div class="login-inner"><div class="auth-tabs"><button class="${state.authTab==='login'?'active':''}" onclick="state.authTab='login';render()">Entrar</button><button class="${state.authTab==='signup'?'active':''}" onclick="state.authTab='signup';render()">Criar conta</button></div>${formHtml}</div></section></div>`;
}

function navItems(){
  if(state.mode==='owner')return [['home','▦','Visão geral'],['companies','▣','Empresas'],['subscriptions','◇','Assinaturas'],['plans','＄','Planos e preços']];
  return [['home','▦','Visão geral'],['business','⌂','Meu negócio'],['services','✂','Serviços'],['team','♙','Equipe'],['products','▤','Produtos'],['bookings','▣','Agendamentos']];
}

function shell(titleLabel,content){
  $('#app').innerHTML=`<div class="app-shell"><header class="topbar"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="top-actions"><span class="role-chip">${esc(titleLabel)}</span><span class="user-chip"><b>${esc(state.sessionUser?.email||'')}</b></span><button class="btn ghost" onclick="logout()">Sair</button></div></header><div class="layout"><aside class="sidebar"><div class="side-label">Menu</div>${navItems().map(([id,ic,n])=>`<button class="nav-item ${state.page===id?'active':''}" onclick="go('${id}')"><span class="nav-icon">${ic}</span>${n}</button>`).join('')}<div class="side-bottom"><div class="eyebrow">LIMA HUB</div><small>Conectado ao Supabase.</small></div></aside><main class="main">${content}</main></div></div>`;
}

function head(title,desc,actions=''){return `<div class="page-head"><div><div class="eyebrow">LIMA HUB</div><h1>${title}</h1><p>${desc}</p></div><div class="head-actions">${actions}</div></div>`}
function stat(label,value,icon,sub='Dados reais',highlight=false){return `<div class="card ${highlight?'stat-card-highlight':''}"><div class="stat-top">${label}<span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="positive">${sub}</div></div>`}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}" class="empty">Nenhum registro encontrado.</td></tr>`}</tbody></table></div>`}

function statusBadge(st){
  const s=String(st||'Pendente');
  let cls='status';
  if(/pendente/i.test(s))cls='status pending';
  else if(/conclu/i.test(s))cls='status done';
  else if(/cancel/i.test(s))cls='status cancelled';
  return `<span class="${cls}">${esc(s)}</span>`;
}

function ownerView(){
  const mrr=state.subscriptions.filter(s=>s.status==='active'||s.status==='Ativa').reduce((a,s)=>a+Number(s.amount||0),0);
  if(state.page==='home'){
    return `${head('Painel geral','Acompanhe empresas e assinaturas ativas.','<button class="btn primary" onclick="openCompanyModal()">+ Cadastrar empresa</button>')}<div class="grid stats">${stat('MRR',money(mrr),'＄')}${stat('Empresas',state.companies.length,'▣')}${stat('Assinaturas',state.subscriptions.length,'◇')}${stat('Status',state.companies.length?'Operacional':'Sem empresas','✓')}</div><section class="card"><div class="section-title"><h2>Empresas cadastradas</h2></div>${table(['Empresa','Slug','Segmento','Status','Ações'],state.companies.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.slug)}</td><td>${esc(c.segment||'—')}</td><td>${statusBadge(c.status||'Ativa')}</td><td><div class="action-group"><button class="btn sm" onclick="openCompanyPublic('${attrEsc(c.slug)}')">Ver vitrine</button></div></td></tr>`))}</section>`;
  }
  if(state.page==='companies'){
    return `${head('Empresas','Gerencie os negócios cadastrados.','<button class="btn primary" onclick="openCompanyModal()">+ Cadastrar empresa</button>')}<section class="card">${table(['Empresa','Slug','Telefone','Status','Ações'],state.companies.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.slug)}</td><td>${esc(c.phone||'—')}</td><td>${statusBadge(c.status||'Ativa')}</td><td><div class="action-group"><button class="btn sm" onclick="toggleCompanyStatus('${attrEsc(c.id)}','${attrEsc(c.status||'Ativa')}')">${(c.status||'Ativa')==='Ativa'?'Pausar':'Ativar'}</button><button class="btn sm danger" onclick="deleteCompany('${attrEsc(c.id)}')">Excluir</button></div></td></tr>`))}</section>`;
  }
  if(state.page==='subscriptions'){
    return `${head('Assinaturas','Cobranças recorrentes registradas.','<button class="btn primary" onclick="openSubscriptionModal()">+ Nova assinatura</button>')}<section class="card">${table(['Empresa','Plano','Valor','Status','Ações'],state.subscriptions.map(s=>`<tr><td><b>${esc(s.company_name||s.company||'—')}</b></td><td>${esc(s.plan||'—')}</td><td>${money(s.amount)}</td><td>${statusBadge(s.status||'Ativa')}</td><td><button class="btn sm danger" onclick="deleteSubscription('${attrEsc(s.id)}')">Excluir</button></td></tr>`))}</section>`;
  }
  const plans=[
    ['Essencial','R$ 59','Entrada: agenda base, catálogo inicial e operação simples.'],
    ['Profissional (Pro)','R$ 99','Segundo plano mais caro: equipe, comissões, bloqueios e link público.'],
    ['Completo','R$ 149','Plano topo: todos os recursos, mídia no Storage e suporte prioritário.']
  ];
  return `${head('Planos e preços','Estrutura de mensalidades do LIMA HUB.')}<div class="grid three-col">${plans.map(p=>`<div class="card"><div class="eyebrow">Plano</div><h2>${p[0]}</h2><div class="stat-value">${p[1]}<small class="mini"> / mês</small></div><p class="muted">${p[2]}</p></div>`).join('')}</div>`;
}

function companyView(){
  const isDraft=!state.company;
  const c=state.company||{
    id:null,
    name:'Minha empresa',
    slug:slugify(state.sessionUser?.email?.split('@')[0]||'minha-empresa'),
    segment:'Geral',
    phone:state.sessionUser?.phone||'',
    address:'',
    description:'',
    open_time:'08:00',
    close_time:'19:00',
    status:'Ativa'
  };

  const today=new Date().toISOString().slice(0,10);
  const monthPrefix=today.slice(0,7);
  const revToday=state.bookings.filter(b=>b.booking_date===today && /confirm|conclu/i.test(b.status||'')).reduce((a,b)=>a+Number(b.price||0),0);
  const revMonth=state.bookings.filter(b=>String(b.booking_date||'').startsWith(monthPrefix) && /confirm|conclu/i.test(b.status||'')).reduce((a,b)=>a+Number(b.price||0),0);

  if(state.page==='home'){
    const draftNotice=isDraft?`<div class="notice">Sua empresa ainda não foi salva no banco. Preencha <b>Meu negócio</b> e clique em <b>Criar / Salvar empresa</b> (ou use os botões ao lado). <button class="btn sm primary" style="margin-left:8px" onclick="go('business')">Cadastrar empresa agora</button></div>`:'';
    return `${head(esc(c.name),'Painel da empresa.',`<button class="btn primary" onclick="sharePage()">↗ Compartilhar página</button>`)}${draftNotice}<div class="grid stats">${stat('Receita hoje',money(revToday),'＄','Confirmados / concluídos')}${stat('Receita no mês',money(revMonth),'◈','Confirmados / concluídos',true)}${stat('Serviços / Equipe',`${state.services.length} / ${state.team.length}`,'✂')}${stat('Agendamentos',state.bookings.length,'▣')}</div><section class="card"><div class="section-title"><h2>Próximos agendamentos</h2></div>${table(['Data','Horário','Cliente','Telefone','Serviço','Profissional','Status','Ações'],state.bookings.slice(0,10).map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.client_name||'')}</td><td>${esc(b.client_phone||'—')}</td><td>${esc(b.service_name||'')}</td><td>${esc(b.professional_name||'—')}</td><td>${statusBadge(b.status||'Pendente')}</td><td><div class="action-group"><button class="btn sm primary" onclick="updateBookingStatus('${attrEsc(b.id)}','Confirmado')">Confirmar</button><button class="btn sm" onclick="updateBookingStatus('${attrEsc(b.id)}','Concluído')">Concluir</button><button class="btn sm danger" onclick="updateBookingStatus('${attrEsc(b.id)}','Cancelado')">Cancelar</button></div></td></tr>`))}</section>`;
  }
  if(state.page==='business'){
    return `${head('Meu negócio','Dados públicos e horários de funcionamento.')}<section class="card"><div class="form-grid"><div class="field"><label>Nome</label><input id="cmpname" value="${esc(c.name)}"></div><div class="field"><label>Slug</label><input id="cmpslug" value="${esc(c.slug)}"></div><div class="field"><label>Telefone / WhatsApp</label><input id="cmpphone" value="${esc(c.phone||'')}"></div><div class="field"><label>Endereço</label><input id="cmpaddr" value="${esc(c.address||'')}"></div><div class="field"><label>Abre às</label><input id="cmpopen" type="time" value="${esc(c.open_time||'08:00')}"></div><div class="field"><label>Fecha às</label><input id="cmpclose" type="time" value="${esc(c.close_time||'19:00')}"></div><div class="field full"><label>Descrição</label><textarea id="cmpdesc" rows="3">${esc(c.description||'')}</textarea></div></div><button class="btn primary" style="margin-top:14px" onclick="saveCompany(this)">${state.company?.id?'Salvar alterações':'Criar / Salvar empresa'}</button></section>`;
  }
  if(state.page==='services'){
    return `${head('Serviços','Catálogo de serviços.','<button class="btn primary" onclick="openServiceModal()">+ Novo serviço</button>')}<section class="card">${table(['Serviço','Categoria','Duração','Preço','Ações'],state.services.map(s=>`<tr><td><span class="person">${s.photo_url?`<img class="thumb-img" src="${esc(s.photo_url)}" alt="${esc(s.name)}">`:''}<b>${esc(s.name)}</b></span></td><td>${esc(s.category||'Geral')}</td><td>${s.duration_min||45} min</td><td>${money(s.price)}</td><td><div class="action-group"><button class="btn sm" onclick="openServiceModal('${attrEsc(s.id)}')">Editar</button><button class="btn sm danger" onclick="deleteRecord('services','${attrEsc(s.id)}')">Excluir</button></div></td></tr>`))}</section>`;
  }
  if(state.page==='team'){
    return `${head('Equipe','Profissionais da empresa.','<button class="btn primary" onclick="openTeamModal()">+ Novo profissional</button>')}<section class="card">${table(['Nome','Função','Comissão','Ações'],state.team.map(p=>`<tr><td><span class="person">${p.photo_url?`<img class="thumb-img" src="${esc(p.photo_url)}" alt="${esc(p.name)}">`:''}<b>${esc(p.name)}</b></span></td><td>${esc(p.role_title||'Profissional')}</td><td>${p.commission_pct||0}%</td><td><div class="action-group"><button class="btn sm" onclick="openTeamModal('${attrEsc(p.id)}')">Editar</button><button class="btn sm danger" onclick="deleteRecord('team_members','${attrEsc(p.id)}')">Excluir</button></div></td></tr>`))}</section>`;
  }
  if(state.page==='products'){
    return `${head('Produtos','Estoque e vitrine.','<button class="btn primary" onclick="openProductModal()">+ Novo produto</button>')}<section class="card">${table(['Produto','Estoque','Preço','Ações'],state.products.map(p=>`<tr><td><span class="person">${p.photo_url?`<img class="thumb-img" src="${esc(p.photo_url)}" alt="${esc(p.name)}">`:''}<b>${esc(p.name)}</b></span></td><td>${p.stock||0} un.</td><td>${money(p.price)}</td><td><div class="action-group"><button class="btn sm" onclick="openProductModal('${attrEsc(p.id)}')">Editar</button><button class="btn sm danger" onclick="deleteRecord('products','${attrEsc(p.id)}')">Excluir</button></div></td></tr>`))}</section>`;
  }
  const q=state.searchQuery.toLowerCase().trim();
  const filt=state.bookingFilter||'Todos';
  const filteredB=state.bookings.filter(b=>{
    const stOk=filt==='Todos'||String(b.status||'Pendente').toLowerCase().includes(filt.toLowerCase());
    const qOk=!q||`${b.client_name||''} ${b.service_name||''} ${b.professional_name||''} ${b.client_phone||''}`.toLowerCase().includes(q);
    return stOk&&qOk;
  });
  const toolbar=`<div class="toolbar"><input class="search-input" placeholder="Buscar por cliente, serviço, profissional..." value="${esc(state.searchQuery)}" oninput="setSearch(this.value)"><div class="filter-pills">${['Todos','Pendente','Confirmado','Concluído','Cancelado'].map(f=>`<button class="${filt===f?'active':''}" onclick="setBookingFilter('${f}')">${f}</button>`).join('')}</div></div>`;
  return `${head('Agendamentos','Confirme, conclua ou cancele horários marcados.')}<section class="card">${toolbar}${filteredB.length?table(['Data','Horário','Cliente','Telefone','Serviço','Profissional','Valor','Status','Ações'],filteredB.map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.client_name||'')}</td><td>${esc(b.client_phone||'—')}</td><td>${esc(b.service_name||'')}</td><td>${esc(b.professional_name||'—')}</td><td>${money(b.price)}</td><td>${statusBadge(b.status||'Pendente')}</td><td><div class="action-group"><button class="btn sm primary" onclick="updateBookingStatus('${attrEsc(b.id)}','Confirmado')">Confirmar</button><button class="btn sm" onclick="updateBookingStatus('${attrEsc(b.id)}','Concluído')">Concluir</button><button class="btn sm danger" onclick="updateBookingStatus('${attrEsc(b.id)}','Cancelado')">Cancelar</button></div></td></tr>`)):emptyBox('📅','Nenhum agendamento encontrado com esse filtro.')}</section>`;
}

function hubView(){
  const list=state.publicCompanies;
  const authAction=state.sessionUser
    ?`<button class="btn ghost" onclick="logout()">Sair</button>`
    :`<button class="btn ghost" onclick="state.mode='auth';render()">Entrar</button>`;
  const bookingsHtml=state.sessionUser
    ?`<section class="card" style="margin-top:22px"><div class="section-title"><h2>Meus agendamentos</h2><span>${state.myBookings.length} registro(s)</span></div>${table(['Data','Horário','Serviço','Profissional','Valor','Status'],state.myBookings.map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.service_name||'')}</td><td>${esc(b.professional_name||'—')}</td><td>${money(b.price)}</td><td>${statusBadge(b.status||'Pendente')}</td></tr>`))}</section>`
    :'';
  $('#app').innerHTML=`<div class="client-nav"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="client-actions">${state.sessionUser?`<span class="user-chip"><b>${esc(state.sessionUser.email)}</b></span>`:''}${authAction}</div></div><div class="client-wrap">${head('Empresas ativas','Escolha um negócio para ver serviços, produtos e agendar.')}<div class="hub-grid">${list.length?list.map(c=>`<div class="card hub-card"><div><div class="eyebrow">${esc(c.segment||'Negócio')}</div><h3>${esc(c.name)}</h3><p class="muted" style="font-size:12px;margin:0">${esc(c.description||c.address||'Atendimento disponível.')}</p></div><button class="btn primary" onclick="openCompanyPublic('${attrEsc(c.slug)}')">Ver página</button></div>`).join(''):`<div class="card empty">Nenhuma empresa ativa no momento.</div>`}</div>${bookingsHtml}</div>`;
}

function clientView(){
  const c=state.company;
  if(!c){$('#app').innerHTML=`<div class="client-wrap"><div class="empty">Empresa não encontrada. <button class="link-btn" onclick="backToHub()">Voltar</button></div></div>`;return}
  const waDigits=onlyDigits(c.phone);
  const waBtn=waDigits?`<a class="btn wa-btn" href="https://wa.me/55${waDigits}" target="_blank" rel="noopener">WhatsApp</a>`:'';
  const hours=c.open_time&&c.close_time?` • ${esc(c.open_time)} às ${esc(c.close_time)}`:'';

  let bodyHtml='';
  if(state.clientTab==='servicos'){
    const teamStrip=state.team.length?`<div class="section-title"><h2>Nossa equipe</h2><span>${state.team.length} profissional(is)</span></div><div class="team-strip">${state.team.map(t=>`<div class="team-chip">${t.photo_url?`<img class="team-avatar" src="${esc(t.photo_url)}" alt="${esc(t.name)}">`:`<div class="team-avatar">${esc((t.name||'P')[0].toUpperCase())}</div>`}<div><b>${esc(t.name)}</b><small>${esc(t.role_title||'Profissional')}</small></div></div>`).join('')}</div>`:'';
    bodyHtml=`${teamStrip}<div class="grid service-grid">${state.services.length?state.services.map(s=>`<article class="card service-card"><div class="service-img-wrap"><div class="service-img" style="background-image:url('${esc(s.photo_url||'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=600&q=80')}')"></div><span class="service-cat">${esc(s.category||'Geral')}</span><span class="service-badge">${s.duration_min||45} min</span></div><div class="service-body"><h3>${esc(s.name)}</h3><p>${esc(s.description||'')}</p><div class="service-price"><span>${money(s.price)}</span><button class="btn primary" onclick="openClientBooking('${attrEsc(s.name)}',${Number(s.price||0)})">Agendar</button></div></div></article>`).join(''):`<div class="card">${emptyBox('✂','Nenhum serviço cadastrado ainda.')}</div>`}</div>`;
  }else if(state.clientTab==='produtos'){
    bodyHtml=`<div class="grid service-grid">${state.products.length?state.products.map(p=>`<article class="card service-card"><div class="service-img" style="background-image:url('${esc(p.photo_url||'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?auto=format&fit=crop&w=600&q=80')}')"></div><div class="service-body"><h3>${esc(p.name)}</h3><p>Estoque: ${p.stock||0} un.</p><div class="service-price"><span>${money(p.price)}</span><span class="status">Disponível</span></div></div></article>`).join(''):'<div class="card empty">Nenhum produto cadastrado.</div>'}</div>`;
  }else{
    bodyHtml=state.sessionUser
      ?`<section class="card">${table(['Data','Horário','Serviço','Profissional','Valor','Status'],state.myBookings.filter(b=>b.company_id===c.id).map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.service_name||'')}</td><td>${esc(b.professional_name||'—')}</td><td>${money(b.price)}</td><td>${statusBadge(b.status||'Pendente')}</td></tr>`))}</section>`
      :`<section class="card empty">Entre na sua conta para acompanhar seus agendamentos.</section>`;
  }

  $('#app').innerHTML=`<div class="client-nav"><div class="brand" style="cursor:pointer" onclick="backToHub()"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="client-actions">${waBtn}<button class="btn ghost" onclick="backToHub()">Empresas</button>${state.sessionUser?`<button class="btn ghost" onclick="logout()">Sair</button>`:`<button class="btn ghost" onclick="state.mode='auth';render()">Entrar</button>`}</div></div><div class="client-wrap"><div class="client-hero"><div><div class="eyebrow">${esc(c.segment||'Empresa')}${hours}</div><h1>${esc(c.name)}</h1><p>${esc(c.description||c.address||'')}</p></div></div><div class="pill-tabs"><button class="${state.clientTab==='servicos'?'active':''}" onclick="state.clientTab='servicos';render()">Serviços</button><button class="${state.clientTab==='produtos'?'active':''}" onclick="state.clientTab='produtos';render()">Produtos</button><button class="${state.clientTab==='agendamentos'?'active':''}" onclick="state.clientTab='agendamentos';loadMyBookings().then(render)">Meus agendamentos</button></div>${bodyHtml}</div>`;
}

function sharePage(){
  const url=`${window.location.origin}${window.location.pathname}?empresa=${encodeURIComponent(state.company.slug)}`;
  const qr=`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(url)}`;
  const waShare=`https://wa.me/?text=${encodeURIComponent('Agende com '+state.company.name+': '+url)}`;
  modal('Compartilhar página',`<div class="field"><label>Link público</label><input id="shareurl" readonly value="${esc(url)}"></div><div style="display:flex;justify-content:center;margin:16px 0"><img src="${qr}" alt="QR Code" width="180" height="180" style="background:#fff;padding:8px;border-radius:12px"></div><div class="action-group" style="justify-content:center"><button class="btn primary" onclick="copyShareUrl()">Copiar link</button><a class="btn wa-btn" href="${waShare}" target="_blank" rel="noopener">Enviar no WhatsApp</a></div>`,'closeModal()','Fechar');
}

async function copyShareUrl(){
  const val=$('#shareurl')?.value||'';
  if(!val)return;
  try{await navigator.clipboard.writeText(val);notify('Link copiado!')}
  catch(_){$('#shareurl').select();document.execCommand('copy');notify('Link copiado!')}
}

function modal(title,body,submit,submitLabel='Salvar'){
  $('#modal')?.remove();
  $('#app').insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="modal"><div class="modal"><div class="modal-head"><h3>${title}</h3><button class="close" onclick="closeModal()">×</button></div>${body}<div class="modal-actions"><button class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary" onclick="${submit}">${submitLabel}</button></div></div></div>`);
}
function closeModal(){state.editingId=null;$('#modal')?.remove()}
function go(p){state.page=p;state.searchQuery='';state.bookingFilter='Todos';render()}

function openCompanyModal(){modal('Cadastrar empresa',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="ncname"></div><div class="field"><label>Slug</label><input id="ncslug"></div><div class="field"><label>Segmento</label><input id="ncseg"></div><div class="field"><label>Owner ID (Auth)</label><input id="ncowner"></div><div class="field full"><label>Telefone</label><input id="ncphone"></div></div>`,'saveCompanyOwner(this)')}
async function saveCompanyOwner(btn){
  await runBusy(btn,async()=>{
    const name=$('#ncname').value.trim();
    const slug=$('#ncslug').value.trim()||slugify(name);
    if(!name){notify('Informe o nome da empresa.');return}
    const {error}=await sb.from('companies').insert({name,slug,segment:$('#ncseg').value.trim()||'Geral',owner_id:$('#ncowner').value.trim()||null,phone:$('#ncphone').value.trim(),status:'Ativa'});
    if(error){notify(trError(error));return}
    closeModal();await loadOwnerData();render();notify('Empresa cadastrada.');
  });
}

async function toggleCompanyStatus(id,cur){
  const next=cur==='Ativa'?'Pausada':'Ativa';
  const {error}=await sb.from('companies').update({status:next}).eq('id',id);
  if(error){notify(trError(error));return}
  await loadOwnerData();render();notify(`Status alterado para ${next}.`);
}

async function deleteCompany(id){
  if(!confirm('Excluir esta empresa?'))return;
  const {error}=await sb.from('companies').delete().eq('id',id);
  if(error){notify(trError(error));return}
  await loadOwnerData();render();notify('Empresa excluída.');
}

function openSubscriptionModal(){modal('Nova assinatura',`<div class="form-grid"><div class="field full"><label>Empresa</label><input id="subcmp"></div><div class="field"><label>Plano</label><select id="subplan"><option>Essencial</option><option>Profissional</option><option>Completo</option></select></div><div class="field"><label>Valor (R$)</label><input id="subamt" type="number" value="99"></div></div>`,'saveSubscription(this)')}
async function saveSubscription(btn){
  await runBusy(btn,async()=>{
    const cmp=$('#subcmp').value.trim();
    if(!cmp){notify('Informe a empresa.');return}
    const {error}=await sb.from('subscriptions').insert({company_name:cmp,plan:$('#subplan').value,amount:Number($('#subamt').value)||0,status:'Ativa'});
    if(error){notify(trError(error));return}
    closeModal();await loadOwnerData();render();notify('Assinatura salva.');
  });
}

async function deleteSubscription(id){
  if(!confirm('Excluir esta assinatura?'))return;
  const {error}=await sb.from('subscriptions').delete().eq('id',id);
  if(error){notify(trError(error));return}
  await loadOwnerData();render();notify('Assinatura excluída.');
}

async function saveCompany(btn){
  await runBusy(btn,async()=>{
    const name=$('#cmpname').value.trim();
    if(!name){notify('Informe o nome da empresa.','warn');return}
    const payload={
      name,
      slug:$('#cmpslug').value.trim()||slugify(name),
      phone:$('#cmpphone').value.trim(),
      address:$('#cmpaddr').value.trim(),
      description:$('#cmpdesc').value.trim(),
      open_time:$('#cmpopen').value||'08:00',
      close_time:$('#cmpclose').value||'19:00'
    };
    let error=null;
    if(state.company?.id){
      ({error}=await sb.from('companies').update(payload).eq('id',state.company.id));
    }else{
      const ins=await sb.from('companies').insert({
        ...payload,
        owner_id:state.sessionUser?.id||null,
        status:'Ativa'
      }).select('*').maybeSingle();
      error=ins.error;
      if(!error&&ins.data)state.company=ins.data;
    }
    if(error){notify(trError(error),'error');return}
    if(state.sessionUser?.id)await loadCompanyByOwner(state.sessionUser.id);
    if(state.company?.id)await loadCompanyModules(state.company.id);
    render();
    notify('Empresa salva com sucesso!','success');
  });
}

async function deleteRecord(tableName,id){
  if(!confirm('Tem certeza que deseja excluir este item?'))return;
  const {error}=await sb.from(tableName).delete().eq('id',id);
  if(error){notify(trError(error));return}
  await loadCompanyModules(state.company.id);render();notify('Item excluído.');
}

async function updateBookingStatus(id,status){
  const {error}=await sb.from('bookings').update({status}).eq('id',id);
  if(error){notify(trError(error));return}
  await loadCompanyModules(state.company.id);render();notify(`Agendamento marcado como ${status}.`);
}

function openServiceModal(id=null){
  const item=id?state.services.find(x=>String(x.id)===String(id)):null;
  state.editingId=item?item.id:null;
  modal(item?'Editar serviço':'Novo serviço',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="sname" value="${esc(item?.name||'')}"></div><div class="field"><label>Categoria</label><input id="scat" value="${esc(item?.category||'')}"></div><div class="field"><label>Preço</label><input id="sprice" type="number" step="0.01" value="${esc(item?.price??'')}"></div><div class="field"><label>Duração (min)</label><input id="sdur" type="number" value="${esc(item?.duration_min??45)}"></div><div class="field full"><label>Descrição</label><textarea id="sdesc" rows="2">${esc(item?.description||'')}</textarea></div><div class="field full"><label>Foto${item?' (opcional para trocar)':''}</label><input id="sphoto" type="file" accept="image/*" onchange="previewFile(this,'sprev')"><img id="sprev" class="upload-preview" ${item?.photo_url?`src="${esc(item.photo_url)}" style="display:block"`:''}></div></div>`,'saveService(this)');
}
async function saveService(btn){
  await runBusy(btn,async()=>{
    const name=$('#sname').value.trim();
    if(!name){notify('Informe o nome do serviço.');return}
    const file=$('#sphoto')?.files?.[0];
    let photo_url=file?await uploadPhoto('service-photos',file,'services'):'';
    const payload={
      name,
      category:$('#scat').value.trim()||'Geral',
      price:Number($('#sprice').value)||0,
      duration_min:Number($('#sdur').value)||45,
      description:$('#sdesc').value.trim()
    };
    if(photo_url)payload.photo_url=photo_url;
    const req=state.editingId
      ?sb.from('services').update(payload).eq('id',state.editingId)
      :sb.from('services').insert({...payload,company_id:state.company.id});
    const {error}=await req;
    if(error){notify(trError(error));return}
    closeModal();await loadCompanyModules(state.company.id);render();notify('Serviço salvo.');
  });
}

function openTeamModal(id=null){
  const item=id?state.team.find(x=>String(x.id)===String(id)):null;
  state.editingId=item?item.id:null;
  modal(item?'Editar profissional':'Novo profissional',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="tname" value="${esc(item?.name||'')}"></div><div class="field"><label>Função</label><input id="trole" value="${esc(item?.role_title||'')}"></div><div class="field"><label>Comissão (%)</label><input id="tcomm" type="number" value="${esc(item?.commission_pct??40)}"></div><div class="field full"><label>Foto${item?' (opcional para trocar)':''}</label><input id="tphoto" type="file" accept="image/*" onchange="previewFile(this,'tprev')"><img id="tprev" class="upload-preview" ${item?.photo_url?`src="${esc(item.photo_url)}" style="display:block"`:''}></div></div>`,'saveTeam(this)');
}
async function saveTeam(btn){
  await runBusy(btn,async()=>{
    const name=$('#tname').value.trim();
    if(!name){notify('Informe o nome do profissional.');return}
    const file=$('#tphoto')?.files?.[0];
    let photo_url=file?await uploadPhoto('team-photos',file,'team'):'';
    const payload={
      name,
      role_title:$('#trole').value.trim()||'Profissional',
      commission_pct:Number($('#tcomm').value)||0
    };
    if(photo_url)payload.photo_url=photo_url;
    const req=state.editingId
      ?sb.from('team_members').update(payload).eq('id',state.editingId)
      :sb.from('team_members').insert({...payload,company_id:state.company.id});
    const {error}=await req;
    if(error){notify(trError(error));return}
    closeModal();await loadCompanyModules(state.company.id);render();notify('Profissional salvo.');
  });
}

function openProductModal(id=null){
  const item=id?state.products.find(x=>String(x.id)===String(id)):null;
  state.editingId=item?item.id:null;
  modal(item?'Editar produto':'Novo produto',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="pname" value="${esc(item?.name||'')}"></div><div class="field"><label>Estoque</label><input id="pstock" type="number" value="${esc(item?.stock??1)}"></div><div class="field"><label>Preço</label><input id="pprice" type="number" step="0.01" value="${esc(item?.price??'')}"></div><div class="field full"><label>Foto${item?' (opcional para trocar)':''}</label><input id="pphoto" type="file" accept="image/*" onchange="previewFile(this,'pprev')"><img id="pprev" class="upload-preview" ${item?.photo_url?`src="${esc(item.photo_url)}" style="display:block"`:''}></div></div>`,'saveProduct(this)');
}
async function saveProduct(btn){
  await runBusy(btn,async()=>{
    const name=$('#pname').value.trim();
    if(!name){notify('Informe o nome do produto.');return}
    const file=$('#pphoto')?.files?.[0];
    let photo_url=file?await uploadPhoto('product-photos',file,'products'):'';
    const payload={
      name,
      stock:Number($('#pstock').value)||0,
      price:Number($('#pprice').value)||0
    };
    if(photo_url)payload.photo_url=photo_url;
    const req=state.editingId
      ?sb.from('products').update(payload).eq('id',state.editingId)
      :sb.from('products').insert({...payload,company_id:state.company.id});
    const {error}=await req;
    if(error){notify(trError(error));return}
    closeModal();await loadCompanyModules(state.company.id);render();notify('Produto salvo.');
  });
}

function openClientBooking(serviceName,price){
  state.selectedSlot='';
  const todayStr=new Date().toISOString().slice(0,10);
  const teamOpts=state.team.length
    ?`<div class="field full"><label>Profissional</label><select id="bprof"><option value="">Sem preferência</option>${state.team.map(t=>`<option value="${esc(t.name)}">${esc(t.name)} (${esc(t.role_title||'Profissional')})</option>`).join('')}</select></div>`
    :'';
  const defName=state.sessionUser?.name||'';
  const defPhone=state.sessionUser?.phone||'';
  modal('Agendar '+serviceName,`<div class="form-grid"><div class="field full"><label>Seu nome</label><input id="bclient" value="${esc(defName)}"></div><div class="field full"><label>Seu WhatsApp / Telefone</label><input id="bphone" type="tel" value="${esc(defPhone)}" placeholder="(92) 99999-9999"></div>${teamOpts}<div class="field full"><label>Data</label><input id="bdate" type="date" value="${todayStr}" min="${todayStr}" onchange="state.selectedSlot='';renderSlotGrid(this.value)"></div><div class="field full"><label>Escolha um horário disponível</label><div id="slotgrid" class="slot-grid"></div><input id="btime" type="hidden"></div></div>`,`saveClientBooking(this,'${attrEsc(serviceName)}',${Number(price||0)})`,'Agendar');
  setTimeout(()=>renderSlotGrid(todayStr),0);
}
async function saveClientBooking(btn,serviceName,price){
  await runBusy(btn,async()=>{
    const client_name=($('#bclient')?.value||'').trim();
    const client_phone=($('#bphone')?.value||'').trim();
    const professional_name=($('#bprof')?.value||'').trim();
    const booking_date=($('#bdate')?.value||'').trim();
    const booking_time=($('#btime')?.value||'').trim();
    if(!client_name||!client_phone||!booking_date||!booking_time){
      notify('Preencha nome, telefone, data e horário.');return;
    }
    const openT=state.company?.open_time||'';
    const closeT=state.company?.close_time||'';
    if(openT&&closeT&&(booking_time<openT||booking_time>closeT)){
      notify(`Horário fora do funcionamento (${openT} às ${closeT}).`);return;
    }
    const {data:conflict}=await sb.from('bookings')
      .select('id')
      .eq('company_id',state.company.id)
      .eq('booking_date',booking_date)
      .eq('booking_time',booking_time)
      .neq('status','Cancelado')
      .limit(1);
    if(conflict&&conflict.length){
      notify('Este horário já está reservado. Escolha outro.');return;
    }
    const payload={
      company_id:state.company.id,
      client_name,
      client_phone,
      professional_name:professional_name||null,
      service_name:serviceName,
      booking_date,
      booking_time,
      price,
      status:'Pendente',
      client_user_id:state.sessionUser?.id||null
    };
    const {error}=await sb.from('bookings').insert(payload);
    if(error){notify(trError(error));return}
    closeModal();
    await loadCompanyModules(state.company.id);
    if(state.sessionUser)await loadMyBookings();
    render();
    notify('Agendamento enviado!');
  });
}

function render(){
  if(state.mode==='hub'){hubView();return}
  if(state.mode==='client'){clientView();return}
  if(state.mode==='owner'){shell('Administrador geral',ownerView());return}
  if(state.mode==='company'){shell(state.company?.name||'Empresa',companyView());return}
  authScreen();
}

(async function boot(){
  const slug=new URLSearchParams(window.location.search).get('empresa');
  if(sb){
    const {data}=await sb.auth.getSession();
    if(data?.session?.user){
      const u=data.session.user;
      state.sessionUser={
        id:u.id,
        email:u.email,
        name:u.user_metadata?.full_name||'',
        phone:u.user_metadata?.phone||''
      };
      if(slug){
        state.mode='client';
        await loadCompanyBySlug(slug);
        await loadMyBookings();
        render();return;
      }
      if(u.id===OWNER_UID){
        state.userRole='owner';state.mode='owner';await loadOwnerData();render();return;
      }
      const {data:prof}=await sb.from('profiles').select('role').eq('id',u.id).maybeSingle();
      state.userRole=prof?.role||u.user_metadata?.role||'owner_company';
      if(state.userRole==='client'){
        await loadPublicCompanies();
        await loadMyBookings();
        state.mode='hub';
        render();return;
      }
      await loadCompanyByOwner(u.id);
      if(state.company){
        state.mode='company';await loadCompanyModules(state.company.id);render();return;
      }
      await loadPublicCompanies();
      state.mode='hub';render();return;
    }
  }
  if(slug){
    state.mode='client';
    await loadCompanyBySlug(slug);
    render();return;
  }
  render();
})();
