function netFailed(){
  net.status = 'offline';
  updateNetBadge(); renderLobby(); updatePlayerConn(); renderAnswers();
}

/* Conecta el juego al adaptador de sala */
function wireRoom(room){
  net.room = room;
  net.status = 'ready';
  room.onPeers(onPeers);
  room.on('state', onStateMsg);
  room.onConnection(ok => {
    net.connected = ok;
    updateNetBadge(); updatePlayerConn();
    if(ok) broadcast();
  });
}

const FAIL_TEXT = {
  'codigo-ocupado': 'el código ya está en uso',
  'sala-no-encontrada': 'no existe ninguna sala con ese código. Revisa el código y que el presentador tenga la página abierta',
  'sin-respuesta': 'el presentador no responde. Puede que la red bloquee la conexión',
  'browser-incompatible': 'este navegador no es compatible',
  'network': 'no hay conexión con el servidor de enlace',
  'server-error': 'el servidor de enlace no responde',
  'socket-error': 'el servidor de enlace no responde'
};

/* Presentador: crea la sala con un código nuevo (reintenta si ya existe) */
function startHostRoom(attempt = 0){
  if(net.room || typeof window.Peer !== 'function'){
    if(!net.room){ net.error = 'no se pudo cargar PeerJS'; netFailed(); }
    return;
  }
  net.status = 'connecting';
  net.canEdit = true;
  renderLobby();
  createRoom(true, makeCode(), room => {
    wireRoom(room);
    renderLobby(); updateNetBadge(); broadcast();
  }, why => {
    if(why === 'codigo-ocupado' && attempt < 4) return startHostRoom(attempt + 1);
    net.error = FAIL_TEXT[why] || why;
    netFailed();
  });
}

/* Piloto: se conecta a la sala del código indicado */
let joining = false;
function connectPlayer(){
  const code = cleanText($('#pCode').value, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
  $('#pCode').value = code;
  if(code.length < 4){ $('#pJoinMsg').textContent = 'Escribe el código de sala que ves en la pantalla del presentador.'; return; }
  if(joining || net.room) return;
  if(typeof window.Peer !== 'function'){ $('#pJoinMsg').textContent = 'No se ha podido cargar la conexión en línea. Revisa tu conexión a Internet.'; return; }
  joining = true;
  $('#pConnect').disabled = true;
  $('#pJoinMsg').textContent = '⏳ Conectando con la sala ' + code + '…';
  createRoom(false, code, room => {
    joining = false;
    wireRoom(room);
    $('#pCodeBox').classList.add('hidden');
    $('#pLaneBox').classList.remove('hidden');
    $('#pJoinMsg').textContent = '';
    try{ history.replaceState(null, '', location.pathname + '?sala=' + code); }catch(e){}
    renderLanePicker(); updatePlayerConn();
  }, why => {
    joining = false;
    $('#pConnect').disabled = false;
    $('#pJoinMsg').textContent = '⚠ No se ha podido conectar: ' + (FAIL_TEXT[why] || why) + '.';
  });
}
$('#pConnect').addEventListener('click', connectPlayer);
$('#pCode').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); connectPlayer(); } });
$('#btnJoinInfo').addEventListener('click', openJoinModal);
$('#joinClose').addEventListener('click', () => $('#joinModal').classList.add('hidden'));
