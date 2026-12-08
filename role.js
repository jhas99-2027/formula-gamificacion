/* =========================================================
   PANTALLA 0: ELEGIR PAPEL
   ========================================================= */
function onlineHost(){ return !!(net.room && net.canEdit && net.status === 'ready'); }

function updateRoleScreen(){
  const note = $('#roleNote');
  note.textContent = (typeof window.Peer === 'function')
    ? 'Los pilotos no necesitan ninguna cuenta: solo el código de sala (o escanear el QR) que verá el presentador.'
    : 'No se ha podido cargar la conexión en línea (¿sin Internet o red bloqueada?). Puedes jugar en una sola pantalla como presentador.';
  $('#rolePlayer').disabled = typeof window.Peer !== 'function';
}

$('#roleHost').addEventListener('click', () => {
  role = 'host';
  showSetup();
  startHostRoom();
});
$('#rolePlayer').addEventListener('click', () => {
  role = 'player';
  let nick = '';
  try{ nick = localStorage.getItem('formulaGamificacion.apodo') || ''; }catch(e){}
  $('#pNick').value = nick;
  showPlayerJoin('');
});

/* Enlace directo para pilotos: …/index.html?sala=CODIGO */
function joinLink(){ return location.origin + location.pathname + '?sala=' + (net.room ? net.room.code : ''); }

/* Pinta el código QR (si la librería está disponible) */
function drawQR(el, text, size){
  el.innerHTML = '';
  if(typeof window.QRCode !== 'function') return;
  try{ new QRCode(el, { text, width:size, height:size, colorDark:'#111111', colorLight:'#ffffff' }); }catch(e){}
}

/* Sala de espera: código, QR y pilotos conectados */
function renderLobby(){
  const el = $('#lobby');
  if(role !== 'host'){ el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = '';
  if(net.status === 'connecting'){ el.textContent = '⏳ Creando la sala en línea…'; return; }
  if(net.status !== 'ready'){
    el.textContent = '⚠ No se ha podido crear la sala en línea' + (net.error ? ' (' + net.error + ')' : '') +
      '. Puedes jugar igualmente en una sola pantalla: los jugadores responden en voz alta.';
    return;
  }
  const wrap = document.createElement('div'); wrap.className = 'lobby-grid';
  const qr = document.createElement('div'); qr.className = 'qr';
  const info = document.createElement('div');
  info.innerHTML = '<div class="code-label">Código de sala</div><div class="code"></div>' +
    '<p>Los pilotos abren esta página, pulsan «Soy piloto» y escriben el código, o escanean el QR. No necesitan cuenta.</p>' +
    '<p class="link"></p>';
  info.querySelector('.code').textContent = net.room.code;
  info.querySelector('.link').textContent = joinLink();
  wrap.append(qr, info);
  el.append(wrap);
  drawQR(qr, joinLink(), 150);

  const chips = document.createElement('div');
  chips.className = 'chips';
  const claimed = state.claims.map((p, i) => p ? i : -1).filter(i => i >= 0);
  if(!claimed.length){
    const c = document.createElement('span');
    c.className = 'pchip off';
    c.textContent = 'Todavía no se ha conectado ningún piloto';
    chips.append(c);
  }
  claimed.forEach(i => chips.append(makeChip(i, '📱 ' + (i + 1) + '. ' + (state.nicks[i] || displayName(i)))));
  el.append(chips);
}

/* Ventana con el QR durante la partida (para quien llegue tarde) */
function openJoinModal(){
  if(!onlineHost()) return;
  $('#joinCode').textContent = net.room.code;
  $('#joinLink').textContent = joinLink();
  drawQR($('#joinQR'), joinLink(), 240);
  $('#joinModal').classList.remove('hidden');
}

