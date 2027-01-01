const $=s=>document.querySelector(s);
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const SUPABASE_URL='https://kiwerhmorqisetbjthqx.supabase.co';
const SUPABASE_KEY='sb_publishable_zJ5WjlD_V1Zfyj795CcS-g_H896CqLL';
const OWNER_UID='cecbc4bd-4457-4d9d-8526-3e09305fdeec';
const sb=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY)||null;

let state={
  mode:'auth', // 'auth' | 'owner' | 'company' | 'client'
  page:'home',
  clientTab:'servicos',
  authTab:'login',
  sessionUser:null,
  companies:[],
  subscriptions:[],
  company:null,
  services:[],
  team:[],
  products:[],
  bookings:[]
};

let toastTimer,devClicks=0,devClickTimer;
function notify(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3000)}

function triggerHiddenDev(){
  devClicks++;clearTimeout(devClickTimer);
  devClickTimer=setTimeout(()=>{devClicks=0},1400);
  if(devClicks>=5){devClicks=0;openOwnerLoginModal()}
}

function openOwnerLoginModal(){
  modal('Acesso do proprietário',`<div class="form-grid"><div class="field full"><label>E-mail</label><input id="owneremail" type="email" autocomplete="username"></div><div class="field full"><label>Senha</label><input id="ownerpass" type="password" autocomplete="current-password"></div></div>`,'loginOwner()');
}

async function loginOwner(){
  const email=($('#owneremail').value||'').trim();
  const password=$('#ownerpass').value||'';
  if(!sb){notify('Supabase indisponível.');return}
  if(!email||!password){notify('Informe e-mail e senha.');return}
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  if(error){notify(error.message||'Credenciais inválidas.');return}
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
  state.mode='owner';state.page='home';
  closeModal();
  await loadOwnerData();
  render();
  notify('Acesso autenticado.');
}

function slugify(text){
  return String(text||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')
    ||('empresa-'+Date.now().toString(36));
}

async function registerAccount(){
  const companyName=($('#regcompany')?.value||'').trim();
  const segment=($('#regsegment')?.value||'').trim()||'Geral';
  const phone=($('#regphone')?.value||'').trim();
  const email=($('#regemail')?.value||'').trim();
  const password=$('#regpass')?.value||'';
  if(!sb){notify('Supabase indisponível.');return}
  if(!companyName){notify('Informe o nome da empresa.');return}
  if(!email||password.length<6){notify('Informe e-mail e senha (mínimo 6 caracteres).');return}

  const slugBase=slugify(companyName);
  const slug=`${slugBase}-${Math.random().toString(36).slice(2,6)}`;

  const {data,error}=await sb.auth.signUp({
    email,
    password,
    options:{data:{company_name:companyName,segment,phone,slug}}
  });
  if(error){notify(error.message||'Não foi possível concluir o cadastro.');return}

  const user=data?.user||null;
  if(!data?.session){
    state.authTab='login';
    render();
    notify('Cadastro criado! Confirme seu e-mail para liberar o acesso.');
    return;
  }

  state.sessionUser={id:user.id,email:user.email};

  // Tenta criar perfil (se tabela profiles existir e permitir insert do próprio uid)
  try{
    await sb.from('profiles').upsert({id:user.id,role:'owner_company'},{onConflict:'id'});
  }catch(_){}

  // Tenta criar empresa vinculada ao owner_id
  const {data:cmp,error:cmpErr}=await sb.from('companies').insert({
    name:companyName,
    slug,
    segment,
    phone,
    owner_id:user.id,
    status:'Ativa'
  }).select('*').maybeSingle();

  if(cmpErr){
    await loadCompanyByOwner(user.id);
    if(!state.company){
      notify('Conta criada. Vincule a empresa no Supabase ou finalize a política RLS.');
      render();
      return;
    }
  }else{
    state.company=cmp||null;
  }

  state.mode='company';
  state.page='home';
  await loadCompanyModules(state.company.id);
  render();
  notify('Empresa cadastrada com sucesso!');
}

async function loginAccount(){
  const email=($('#loginemail').value||'').trim();
  const password=$('#loginpass').value||'';
  if(!sb){notify('Supabase indisponível.');return}
  if(!email||!password){notify('Informe e-mail e senha.');return}
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  if(error){notify(error.message||'Credenciais inválidas.');return}
  state.sessionUser={id:data.user.id,email:data.user.email};
  if(data.user.id===OWNER_UID){
    state.mode='owner';state.page='home';
    await loadOwnerData();
    render();
    return;
  }
  await loadCompanyByOwner(data.user.id);
  if(!state.company){
    notify('Nenhuma empresa vinculada a esta conta.');
    render();
    return;
  }
  state.mode='company';state.page='home';
  await loadCompanyModules(state.company.id);
  render();
}

async function logout(){
  if(sb)try{await sb.auth.signOut()}catch(_){}
  state.sessionUser=null;state.company=null;state.companies=[];state.subscriptions=[];
  state.services=[];state.team=[];state.products=[];state.bookings=[];
  state.mode='auth';state.page='home';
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

async function loadCompanyModules(companyId){
  if(!sb||!companyId)return;
  const [svc,tm,prd,bkg]=await Promise.all([
    sb.from('services').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('team_members').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('products').select('*').eq('company_id',companyId).order('created_at',{ascending:false}),
    sb.from('bookings').select('*').eq('company_id',companyId).order('booking_date',{ascending:true})
  ]);
  state.services=svc.data||[];
  state.team=tm.data||[];
  state.products=prd.data||[];
  state.bookings=bkg.data||[];
}

async function uploadPhoto(bucket,file,folder){
  if(!file)return '';
  if(!file.type.startsWith('image/')){notify('Arquivo inválido.');return ''}
  if(file.size>5*1024*1024){notify('Imagem acima de 5 MB.');return ''}
  if(!sb||!state.sessionUser){notify('Sessão necessária para upload.');return ''}
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
  const path=`${folder}/${state.sessionUser.id}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`;
  const {error}=await sb.storage.from(bucket).upload(path,file,{upsert:false});
  if(error){notify(error.message||'Falha no upload.');return ''}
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
  const isSignup=state.authTab==='signup';
  const formHtml=isSignup
    ?`<div class="eyebrow">Novo cadastro</div><h2>Criar conta e empresa</h2><p>Cadastre sua conta de acesso e os dados iniciais do seu negócio.</p><div class="form-grid"><div class="field full"><label>Nome da empresa</label><input id="regcompany" type="text" placeholder="Ex.: Barbearia Central"></div><div class="field"><label>Segmento</label><input id="regsegment" type="text" placeholder="Ex.: Barbearia"></div><div class="field"><label>Telefone / WhatsApp</label><input id="regphone" type="tel" placeholder="(92) 99999-9999"></div><div class="field full"><label>E-mail</label><input id="regemail" type="email" autocomplete="email"></div><div class="field full"><label>Senha (mín. 6 caracteres)</label><input id="regpass" type="password" autocomplete="new-password"></div></div><button class="btn primary" style="width:100%;margin-top:14px" onclick="registerAccount()">Cadastrar empresa</button><div class="auth-note">Se a confirmação de e-mail estiver ativa no Supabase, confirme o link enviado antes de entrar.</div>`
    :`<div class="eyebrow">Acesso</div><h2>Entrar no LIMA HUB</h2><p>Use o e-mail e a senha da conta vinculada à sua empresa.</p><div class="form-grid"><div class="field full"><label>E-mail</label><input id="loginemail" type="email" autocomplete="username"></div><div class="field full"><label>Senha</label><input id="loginpass" type="password" autocomplete="current-password"></div></div><button class="btn primary" style="width:100%;margin-top:14px" onclick="loginAccount()">Entrar</button><div class="login-foot">Não tem conta? Alterna para <b>Criar conta</b> acima.</div>`;

  $('#app').innerHTML=`<div class="login-screen"><section class="login-visual"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div><div class="eyebrow">Uma plataforma. Vários negócios.</div><h1>Seu negócio em outro <span>nível.</span></h1><p>Cadastre sua empresa ou acesse sua conta com e-mail e senha.</p></div><div class="mini hidden-dev-trigger" onclick="triggerHiddenDev()">LIMA HUB • VERSÃO FINAL</div></section><section class="login-panel"><div class="login-inner"><div class="auth-tabs"><button class="${!isSignup?'active':''}" onclick="state.authTab='login';render()">Entrar</button><button class="${isSignup?'active':''}" onclick="state.authTab='signup';render()">Criar conta</button></div>${formHtml}</div></section></div>`;
}

function navItems(){
  if(state.mode==='owner')return [['home','▦','Visão geral'],['companies','▣','Empresas'],['subscriptions','◇','Assinaturas'],['plans','＄','Planos e preços']];
  return [['home','▦','Visão geral'],['business','⌂','Meu negócio'],['services','✂','Serviços'],['team','♙','Equipe'],['products','▤','Produtos'],['bookings','▣','Agendamentos']];
}

function shell(titleLabel,content){
  $('#app').innerHTML=`<div class="app-shell"><header class="topbar"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="top-actions"><span class="role-chip">${esc(titleLabel)}</span><span class="user-chip"><b>${esc(state.sessionUser?.email||'')}</b></span><button class="btn ghost" onclick="logout()">Sair</button></div></header><div class="layout"><aside class="sidebar"><div class="side-label">Menu</div>${navItems().map(([id,ic,n])=>`<button class="nav-item ${state.page===id?'active':''}" onclick="go('${id}')"><span class="nav-icon">${ic}</span>${n}</button>`).join('')}<div class="side-bottom"><div class="eyebrow">LIMA HUB</div><small>Conectado ao Supabase.</small></div></aside><main class="main">${content}</main></div></div>`;
}

function head(title,desc,actions=''){return `<div class="page-head"><div><div class="eyebrow">LIMA HUB</div><h1>${title}</h1><p>${desc}</p></div><div class="head-actions">${actions}</div></div>`}
function stat(label,value,icon,sub='Dados reais'){return `<div class="card"><div class="stat-top">${label}<span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="positive">${sub}</div></div>`}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}" class="empty">Nenhum registro encontrado.</td></tr>`}</tbody></table></div>`}

function ownerView(){
  const mrr=state.subscriptions.filter(s=>s.status==='active'||s.status==='Ativa').reduce((a,s)=>a+Number(s.amount||0),0);
  if(state.page==='home'){
    return `${head('Painel geral','Acompanhe empresas e assinaturas ativas.','<button class="btn primary" onclick="openCompanyModal()">+ Cadastrar empresa</button>')}<div class="grid stats">${stat('MRR',money(mrr),'＄')}${stat('Empresas',state.companies.length,'▣')}${stat('Assinaturas',state.subscriptions.length,'◇')}${stat('Status',state.companies.length?'Operacional':'Sem empresas','✓')}</div><section class="card"><div class="section-title"><h2>Empresas cadastradas</h2></div>${table(['Empresa','Slug','Segmento','Status'],state.companies.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.slug)}</td><td>${esc(c.segment||'—')}</td><td><span class="status">${esc(c.status||'Ativa')}</span></td></tr>`))}</section>`;
  }
  if(state.page==='companies'){
    return `${head('Empresas','Gerencie os negócios cadastrados.','<button class="btn primary" onclick="openCompanyModal()">+ Cadastrar empresa</button>')}<section class="card">${table(['Empresa','Slug','Telefone','Cidade'],state.companies.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.slug)}</td><td>${esc(c.phone||'—')}</td><td>${esc(c.address||'—')}</td></tr>`))}</section>`;
  }
  if(state.page==='subscriptions'){
    return `${head('Assinaturas','Cobranças recorrentes registradas.','<button class="btn primary" onclick="openSubscriptionModal()">+ Nova assinatura</button>')}<section class="card">${table(['Empresa','Plano','Valor','Status'],state.subscriptions.map(s=>`<tr><td><b>${esc(s.company_name||s.company||'—')}</b></td><td>${esc(s.plan||'—')}</td><td>${money(s.amount)}</td><td><span class="status">${esc(s.status||'Ativa')}</span></td></tr>`))}</section>`;
  }
  const plans=[
    ['Essencial','R$ 59','Entrada: agenda base, catálogo inicial e operação simples.'],
    ['Profissional (Pro)','R$ 99','Segundo plano mais caro: equipe, comissões, bloqueios e link público.'],
    ['Completo','R$ 149','Plano topo: todos os recursos, mídia no Storage e suporte prioritário.']
  ];
  return `${head('Planos e preços','Estrutura de mensalidades do LIMA HUB.')}<div class="grid three-col">${plans.map(p=>`<div class="card"><div class="eyebrow">Plano</div><h2>${p[0]}</h2><div class="stat-value">${p[1]}<small class="mini"> / mês</small></div><p class="muted">${p[2]}</p></div>`).join('')}</div>`;
}

function companyView(){
  const c=state.company;
  if(!c)return `${head('Sem empresa vinculada','Esta conta não possui empresa cadastrada.')}<section class="card"><div class="empty">Solicite ao administrador o vínculo da sua empresa.</div></section>`;
  if(state.page==='home'){
    return `${head(esc(c.name),'Painel da empresa.',`<button class="btn primary" onclick="sharePage()">↗ Compartilhar página</button>`)}<div class="grid stats">${stat('Serviços',state.services.length,'✂')}${stat('Equipe',state.team.length,'♙')}${stat('Produtos',state.products.length,'▤')}${stat('Agendamentos',state.bookings.length,'▣')}</div><section class="card"><div class="section-title"><h2>Próximos agendamentos</h2></div>${table(['Data','Horário','Cliente','Serviço','Status'],state.bookings.map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.client_name||'')}</td><td>${esc(b.service_name||'')}</td><td><span class="status">${esc(b.status||'Confirmado')}</span></td></tr>`))}</section>`;
  }
  if(state.page==='business'){
    return `${head('Meu negócio','Dados públicos da empresa.')}<section class="card"><div class="form-grid"><div class="field"><label>Nome</label><input id="cmpname" value="${esc(c.name)}"></div><div class="field"><label>Slug</label><input id="cmpslug" value="${esc(c.slug)}"></div><div class="field"><label>Telefone</label><input id="cmpphone" value="${esc(c.phone||'')}"></div><div class="field"><label>Endereço</label><input id="cmpaddr" value="${esc(c.address||'')}"></div><div class="field full"><label>Descrição</label><textarea id="cmpdesc" rows="3">${esc(c.description||'')}</textarea></div></div><button class="btn primary" style="margin-top:14px" onclick="saveCompany()">Salvar</button></section>`;
  }
  if(state.page==='services'){
    return `${head('Serviços','Catálogo de serviços.','<button class="btn primary" onclick="openServiceModal()">+ Novo serviço</button>')}<section class="card">${table(['Serviço','Categoria','Duração','Preço'],state.services.map(s=>`<tr><td><span class="person">${s.photo_url?`<img class="thumb-img" src="${esc(s.photo_url)}" alt="${esc(s.name)}">`:''}<b>${esc(s.name)}</b></span></td><td>${esc(s.category||'Geral')}</td><td>${s.duration_min||45} min</td><td>${money(s.price)}</td></tr>`))}</section>`;
  }
  if(state.page==='team'){
    return `${head('Equipe','Profissionais da empresa.','<button class="btn primary" onclick="openTeamModal()">+ Novo profissional</button>')}<section class="card">${table(['Nome','Função','Comissão'],state.team.map(p=>`<tr><td><span class="person">${p.photo_url?`<img class="thumb-img" src="${esc(p.photo_url)}" alt="${esc(p.name)}">`:''}<b>${esc(p.name)}</b></span></td><td>${esc(p.role_title||'Profissional')}</td><td>${p.commission_pct||0}%</td></tr>`))}</section>`;
  }
  if(state.page==='products'){
    return `${head('Produtos','Estoque e vitrine.','<button class="btn primary" onclick="openProductModal()">+ Novo produto</button>')}<section class="card">${table(['Produto','Estoque','Preço'],state.products.map(p=>`<tr><td><span class="person">${p.photo_url?`<img class="thumb-img" src="${esc(p.photo_url)}" alt="${esc(p.name)}">`:''}<b>${esc(p.name)}</b></span></td><td>${p.stock||0} un.</td><td>${money(p.price)}</td></tr>`))}</section>`;
  }
  return `${head('Agendamentos','Horários marcados pelos clientes.')}<section class="card">${table(['Data','Horário','Cliente','Serviço','Status'],state.bookings.map(b=>`<tr><td>${esc(b.booking_date||'')}</td><td>${esc(b.booking_time||'')}</td><td>${esc(b.client_name||'')}</td><td>${esc(b.service_name||'')}</td><td><span class="status">${esc(b.status||'Pendente')}</span></td></tr>`))}</section>`;
}

function clientView(){
  const c=state.company;
  if(!c){$('#app').innerHTML=`<div class="client-wrap"><div class="empty">Empresa não encontrada.</div></div>`;return}
  const items=state.clientTab==='servicos'
    ?`<div class="grid service-grid">${state.services.map(s=>`<article class="card service-card"><div class="service-img" style="background-image:url('${esc(s.photo_url||'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=600&q=80')}')"></div><div class="service-body"><h3>${esc(s.name)}</h3><p>${esc(s.description||'')}</p><div class="service-price"><span>${money(s.price)}</span><button class="btn primary" onclick="openClientBooking('${esc(s.name)}',${Number(s.price||0)})">Agendar</button></div></div></article>`).join('')}</div>`
    :`<div class="grid service-grid">${state.products.map(p=>`<article class="card service-card"><div class="service-img" style="background-image:url('${esc(p.photo_url||'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?auto=format&fit=crop&w=600&q=80')}')"></div><div class="service-body"><h3>${esc(p.name)}</h3><p>Estoque: ${p.stock||0} un.</p><div class="service-price"><span>${money(p.price)}</span><span class="status">Disponível</span></div></div></article>`).join('')}</div>`;
  $('#app').innerHTML=`<div class="client-nav"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="client-actions"><button class="btn ghost" onclick="logout()">Entrar</button></div></div><div class="client-wrap"><div class="client-hero"><div><div class="eyebrow">${esc(c.name)}</div><h1>${esc(c.name)}</h1><p>${esc(c.description||'')}</p></div></div><div class="pill-tabs"><button class="${state.clientTab==='servicos'?'active':''}" onclick="state.clientTab='servicos';render()">Serviços</button><button class="${state.clientTab==='produtos'?'active':''}" onclick="state.clientTab='produtos';render()">Produtos</button></div>${items}</div>`;
}

function sharePage(){
  const url=`${window.location.origin}${window.location.pathname}?empresa=${encodeURIComponent(state.company.slug)}`;
  const qr=`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(url)}`;
  modal('Compartilhar página',`<div class="field"><label>Link público</label><input readonly value="${esc(url)}"></div><div style="display:flex;justify-content:center;margin:16px 0"><img src="${qr}" alt="QR Code" width="180" height="180" style="background:#fff;padding:8px;border-radius:12px"></div>`,'closeModal()');
}

function modal(title,body,submit){$('#app').insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="modal"><div class="modal"><div class="modal-head"><h3>${title}</h3><button class="close" onclick="closeModal()">×</button></div>${body}<div class="modal-actions"><button class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary" onclick="${submit}">Salvar</button></div></div></div>`)}
function closeModal(){$('#modal')?.remove()}
function go(p){state.page=p;render()}

function openCompanyModal(){modal('Cadastrar empresa',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="ncname"></div><div class="field"><label>Slug</label><input id="ncslug"></div><div class="field"><label>Segmento</label><input id="ncseg"></div><div class="field"><label>Owner ID (Auth)</label><input id="ncowner"></div><div class="field full"><label>Telefone</label><input id="ncphone"></div></div>`,'saveCompanyOwner()')}
async function saveCompanyOwner(){
  const {error}=await sb.from('companies').insert({name:$('#ncname').value.trim(),slug:$('#ncslug').value.trim(),segment:$('#ncseg').value.trim(),owner_id:$('#ncowner').value.trim()||null,phone:$('#ncphone').value.trim()});
  if(error){notify(error.message);return}
  closeModal();await loadOwnerData();render();notify('Empresa cadastrada.');
}

function openSubscriptionModal(){modal('Nova assinatura',`<div class="form-grid"><div class="field full"><label>Empresa</label><input id="subcmp"></div><div class="field"><label>Plano</label><select id="subplan"><option>Essencial</option><option>Profissional</option><option>Completo</option></select></div><div class="field"><label>Valor (R$)</label><input id="subamt" type="number" value="99"></div></div>`,'saveSubscription()')}
async function saveSubscription(){
  const {error}=await sb.from('subscriptions').insert({company_name:$('#subcmp').value.trim(),plan:$('#subplan').value,amount:Number($('#subamt').value)||0,status:'Ativa'});
  if(error){notify(error.message);return}
  closeModal();await loadOwnerData();render();notify('Assinatura salva.');
}

async function saveCompany(){
  const {error}=await sb.from('companies').update({name:$('#cmpname').value.trim(),slug:$('#cmpslug').value.trim(),phone:$('#cmpphone').value.trim(),address:$('#cmpaddr').value.trim(),description:$('#cmpdesc').value.trim()}).eq('id',state.company.id);
  if(error){notify(error.message);return}
  await loadCompanyByOwner(state.sessionUser.id);render();notify('Dados salvos.');
}

function openServiceModal(){modal('Novo serviço',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="sname"></div><div class="field"><label>Categoria</label><input id="scat"></div><div class="field"><label>Preço</label><input id="sprice" type="number" step="0.01"></div><div class="field"><label>Duração (min)</label><input id="sdur" type="number" value="45"></div><div class="field full"><label>Foto</label><input id="sphoto" type="file" accept="image/*" onchange="previewFile(this,'sprev')"><img id="sprev" class="upload-preview"></div></div>`,'saveService()')}
async function saveService(){
  const photo_url=await uploadPhoto('service-photos',$('#sphoto')?.files?.[0],'services');
  const {error}=await sb.from('services').insert({company_id:state.company.id,name:$('#sname').value.trim(),category:$('#scat').value.trim()||'Geral',price:Number($('#sprice').value)||0,duration_min:Number($('#sdur').value)||45,photo_url});
  if(error){notify(error.message);return}
  closeModal();await loadCompanyModules(state.company.id);render();notify('Serviço salvo.');
}

function openTeamModal(){modal('Novo profissional',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="tname"></div><div class="field"><label>Função</label><input id="trole"></div><div class="field"><label>Comissão (%)</label><input id="tcomm" type="number" value="40"></div><div class="field full"><label>Foto</label><input id="tphoto" type="file" accept="image/*" onchange="previewFile(this,'tprev')"><img id="tprev" class="upload-preview"></div></div>`,'saveTeam()')}
async function saveTeam(){
  const photo_url=await uploadPhoto('team-photos',$('#tphoto')?.files?.[0],'team');
  const {error}=await sb.from('team_members').insert({company_id:state.company.id,name:$('#tname').value.trim(),role_title:$('#trole').value.trim()||'Profissional',commission_pct:Number($('#tcomm').value)||0,photo_url});
  if(error){notify(error.message);return}
  closeModal();await loadCompanyModules(state.company.id);render();notify('Profissional salvo.');
}

function openProductModal(){modal('Novo produto',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="pname"></div><div class="field"><label>Estoque</label><input id="pstock" type="number" value="1"></div><div class="field"><label>Preço</label><input id="pprice" type="number" step="0.01"></div><div class="field full"><label>Foto</label><input id="pphoto" type="file" accept="image/*" onchange="previewFile(this,'pprev')"><img id="pprev" class="upload-preview"></div></div>`,'saveProduct()')}
async function saveProduct(){
  const photo_url=await uploadPhoto('product-photos',$('#pphoto')?.files?.[0],'products');
  const {error}=await sb.from('products').insert({company_id:state.company.id,name:$('#pname').value.trim(),stock:Number($('#pstock').value)||0,price:Number($('#pprice').value)||0,photo_url});
  if(error){notify(error.message);return}
  closeModal();await loadCompanyModules(state.company.id);render();notify('Produto salvo.');
}

function openClientBooking(serviceName,price){
  modal('Agendar '+serviceName,`<div class="form-grid"><div class="field full"><label>Seu nome</label><input id="bclient"></div><div class="field"><label>Data</label><input id="bdate" type="date"></div><div class="field"><label>Horário</label><input id="btime" type="time"></div></div>`,`saveClientBooking('${esc(serviceName)}',${price})`)}
async function saveClientBooking(serviceName,price){
  const {error}=await sb.from('bookings').insert({company_id:state.company.id,client_name:$('#bclient').value.trim(),service_name:serviceName,booking_date:$('#bdate').value,booking_time:$('#btime').value,price,status:'Pendente'});
  if(error){notify(error.message);return}
  closeModal();notify('Agendamento enviado.');
}

function render(){
  if(state.mode==='client'){clientView();return}
  if(state.mode==='owner'){shell('Administrador geral',ownerView());return}
  if(state.mode==='company'){shell(state.company?.name||'Empresa',companyView());return}
  authScreen();
}

(async function boot(){
  const slug=new URLSearchParams(window.location.search).get('empresa');
  if(slug){
    state.mode='client';
    await loadCompanyBySlug(slug);
    render();
    return;
  }
  if(sb){
    const {data}=await sb.auth.getSession();
    if(data?.session?.user){
      state.sessionUser={id:data.session.user.id,email:data.session.user.email};
      if(data.session.user.id===OWNER_UID){
        state.mode='owner';await loadOwnerData();render();return;
      }
      await loadCompanyByOwner(data.session.user.id);
      if(state.company){
        state.mode='company';await loadCompanyModules(state.company.id);render();return;
      }
    }
  }
  render();
})();
