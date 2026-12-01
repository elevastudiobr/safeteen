import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import {
  Activity, AlertTriangle, BatteryFull, Bell, Bluetooth, Check, CheckCheck, ChevronRight,
  Clock3, Copy, Heart, LayoutDashboard, LifeBuoy, MapPin, Menu, Navigation, Radio,
  Settings, Shield, ShieldCheck, Siren, Smartphone, Watch, Wifi, X, Zap, History,
  Volume2, VolumeX, Users, RefreshCw, Power, LocateFixed, FileText
} from 'lucide-react'

const DEMO_LOCATION = [-22.7548, -47.1489]
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null
const realtimeRoom = (code) => `safeteen:${String(code).trim().toLowerCase()}`
const fmtTime = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const makeRoom = () => `st-${Math.random().toString(36).slice(2, 10)}`
const seedHistory = [68, 70, 69, 73, 72, 75, 71, 74, 76, 72, 70, 73].map((bpm, i) => ({ time: `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, bpm }))

function RecenterMap({ center }) {
  const map = useMap()
  useEffect(() => { map.setView(center, 15) }, [center, map])
  return null
}

function MapView({ position }) {
  return <div className="map-wrap"><MapContainer center={position} zoom={15} scrollWheelZoom>
    <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    <RecenterMap center={position}/>
    <CircleMarker center={position} radius={10} pathOptions={{ color: '#a5b4fc', fillColor: '#6579ee', fillOpacity: .95, weight: 4 }}><Popup>Localização simulada da pulseira SafeTeen</Popup></CircleMarker>
  </MapContainer><div className="map-tag"><i/> POSIÇÃO DEMONSTRATIVA</div></div>
}
function Stat({ icon: Icon, label, value, detail, color = 'blue' }) { return <div className="stat-card"><div className={`stat-icon ${color}`}><Icon size={18}/></div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-detail">{detail}</span></div> }
function App() {
  const deviceMode = window.location.pathname.replace(/\/$/, '').endsWith('/pulseira')
  const [active, setActive] = useState('overview')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [roomId, setRoomId] = useState(makeRoom)
  const [roomInput, setRoomInput] = useState(new URLSearchParams(window.location.search).get('sala') || '')
  const [peerState, setPeerState] = useState('starting')
  const [peerError, setPeerError] = useState('')
  const [connected, setConnected] = useState(false)
  const [heartRate, setHeartRate] = useState(74)
  const [battery, setBattery] = useState(92)
  const [position, setPosition] = useState(DEMO_LOCATION)
  const [history, setHistory] = useState(seedHistory)
  const [events, setEvents] = useState([
    { id: 1, title: 'Sistema iniciado', detail: 'Painel de demonstração pronto para uso', time: fmtTime(), kind: 'ok' },
    { id: 2, title: 'Localização disponível', detail: 'Paulínia, São Paulo · dado fictício', time: fmtTime(), kind: 'info' }
  ])
  const [emergency, setEmergency] = useState(null)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [notificationEnabled, setNotificationEnabled] = useState(false)
  const [toast, setToast] = useState('')
  const [simulated, setSimulated] = useState(false)
  const [ackReceived, setAckReceived] = useState(false)
  const [deviceName, setDeviceName] = useState('SafeTeen One · ST-001')
  const channelRef = useRef(null)
  const connectTimeoutRef = useRef(null)
  const helloIntervalRef = useRef(null)
  const panelReadyIntervalRef = useRef(null)
  const handshakeRef = useRef(false)
  const audioRef = useRef(null)
  const alarmTimerRef = useRef(null)
  const toastTimerRef = useRef(null)

  const notify = useCallback((message) => { setToast(message); clearTimeout(toastTimerRef.current); toastTimerRef.current = setTimeout(() => setToast(''), 3200) }, [])
  const addEvent = useCallback((item) => setEvents(old => [{ id: Date.now() + Math.random(), time: fmtTime(), ...item }, ...old].slice(0, 30)), [])
  const playTone = useCallback(() => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      const ctx = audioRef.current || new Ctx(); audioRef.current = ctx
      if (ctx.state === 'suspended') ctx.resume()
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.type = 'square'; osc.frequency.value = 880
      gain.gain.setValueAtTime(.0001, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.12, ctx.currentTime + .03); gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .32)
      osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .34)
    } catch (e) { console.warn(e) }
  }, [])
  const startAlarm = useCallback(() => { if (!soundEnabled) return; clearInterval(alarmTimerRef.current); playTone(); alarmTimerRef.current = setInterval(playTone, 850) }, [soundEnabled, playTone])
  const stopAlarm = useCallback(() => { clearInterval(alarmTimerRef.current); alarmTimerRef.current = null }, [])

  const receive = useCallback((data) => {
    if (!data || typeof data !== 'object') return
    if (data.type === 'hello' && !deviceMode) {
      setConnected(true); setPeerState('connected'); setPeerError('')
      addEvent({ title: 'Pulseira conectada', detail: 'Dispositivo entrou na sala SafeTeen', kind: 'ok' })
      channelRef.current?.send({ type: 'broadcast', event: 'safe-message', payload: { data: { type: 'panel-ready', time: fmtTime() } } })
    }
    if (data.type === 'panel-ready' && deviceMode) {
      handshakeRef.current = true
      clearTimeout(connectTimeoutRef.current)
      clearInterval(helloIntervalRef.current)
      helloIntervalRef.current = null
      setConnected(true); setPeerState('connected'); setPeerError('')
      notify('Conexão estabelecida com o painel')
      addEvent({ title: 'Painel do responsável conectado', detail: 'Canal SafeTeen Realtime ativo', kind: 'ok' })
    }
    if (data.type === 'telemetry') {
      if (Number.isFinite(data.bpm)) { setHeartRate(data.bpm); setHistory(old => [...old.slice(-17), { time: fmtTime().slice(0, 5), bpm: data.bpm }]) }
      if (Number.isFinite(data.battery)) setBattery(data.battery)
      if (Array.isArray(data.position) && data.position.length === 2) setPosition(data.position)
    }
    if (data.type === 'sos') {
      const item = { id: data.id || Date.now(), time: data.time || fmtTime(), location: data.location || 'Paulínia, São Paulo — localização demonstrativa', acknowledged: false }
      setEmergency(item); addEvent({ title: 'EMERGÊNCIA SOS RECEBIDA', detail: 'Pedido de ajuda recebido da pulseira', kind: 'danger' }); startAlarm()
      if (notificationEnabled && 'Notification' in window && Notification.permission === 'granted') new Notification('SafeTeen — Emergência SOS', { body: 'Um pedido de ajuda foi acionado pela pulseira.' })
    }
    if (data.type === 'ack') { setEmergency(old => old ? { ...old, acknowledged: true } : old); setAckReceived(true); addEvent({ title: 'Alerta reconhecido', detail: 'O responsável confirmou o recebimento', kind: 'ok' }) }
    if (data.type === 'clear') { setEmergency(null); stopAlarm(); addEvent({ title: 'Ocorrência encerrada', detail: 'O responsável encerrou a ocorrência', kind: 'ok' }) }
  }, [addEvent, deviceMode, notificationEnabled, startAlarm, stopAlarm])

  useEffect(() => {
    if (deviceMode) { setPeerState('ready'); return }
    if (!supabase) {
      setPeerState('error')
      setPeerError('Supabase não configurado. Confira VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.')
      return
    }
    setPeerState('starting')
    setPeerError('')
    setConnected(false)
    const channel = supabase.channel(realtimeRoom(roomId), { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'safe-message' }, ({ payload }) => receive(payload?.data))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') { setPeerState('ready'); setPeerError('') }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setPeerState('error')
          setPeerError('Não foi possível conectar ao Supabase Realtime. Confira a internet e as configurações do projeto.')
        }
      })
    channelRef.current = channel
    return () => {
      setConnected(false)
      if (channelRef.current === channel) channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [roomId, deviceMode, receive])

  // O painel anuncia que está disponível continuamente enquanto aguarda a pulseira.
  // Isso evita perder o primeiro 'hello' quando os dois navegadores entram na sala em momentos diferentes.
  useEffect(() => {
    if (deviceMode || connected || !channelRef.current) {
      clearInterval(panelReadyIntervalRef.current)
      panelReadyIntervalRef.current = null
      return
    }
    const announce = () => {
      channelRef.current?.send({ type: 'broadcast', event: 'safe-message', payload: { data: { type: 'panel-ready', time: fmtTime() } } })
    }
    announce()
    panelReadyIntervalRef.current = setInterval(announce, 1500)
    return () => {
      clearInterval(panelReadyIntervalRef.current)
      panelReadyIntervalRef.current = null
    }
  }, [deviceMode, connected, peerState])

  useEffect(() => {
    if (!deviceMode || !connected) return
    const timer = setInterval(() => {
      channelRef.current?.send({ type: 'broadcast', event: 'safe-message', payload: { data: {
        type: 'telemetry', bpm: 68 + Math.round(Math.random() * 20),
        battery: 90 + Math.round(Math.random() * 8),
        position: [DEMO_LOCATION[0] + (Math.random() - .5) * .001, DEMO_LOCATION[1] + (Math.random() - .5) * .001]
      } } })
    }, 3500)
    return () => clearInterval(timer)
  }, [deviceMode, connected])

  useEffect(() => {
    if (deviceMode || connected) return
    const timer = setInterval(() => { setHeartRate(v => Math.max(62, Math.min(96, v + Math.round(Math.random() * 6 - 3)))); setPosition(([lat, lng]) => [lat + (Math.random() - .5) * .00004, lng + (Math.random() - .5) * .00004]) }, 4500)
    return () => clearInterval(timer)
  }, [deviceMode, connected])

  useEffect(() => () => {
    stopAlarm(); clearTimeout(toastTimerRef.current); clearTimeout(connectTimeoutRef.current)
    clearInterval(helloIntervalRef.current); clearInterval(panelReadyIntervalRef.current)
    if (channelRef.current && supabase) supabase.removeChannel(channelRef.current)
  }, [stopAlarm])

  const connectDevice = async () => {
    const code = roomInput.trim().toLowerCase()
    if (!code) { notify('Digite o código exibido no painel do responsável'); return }
    if (!supabase) {
      setPeerState('error'); setPeerError('Supabase não configurado. Confira as variáveis de ambiente.'); return
    }
    window.history.replaceState({}, '', `/pulseira?sala=${encodeURIComponent(code)}`)
    setPeerState('connecting'); setPeerError(''); setConnected(false); handshakeRef.current = false
    if (channelRef.current) {
      try { await supabase.removeChannel(channelRef.current) } catch {}
      channelRef.current = null
    }
    const channel = supabase.channel(realtimeRoom(code), { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'safe-message' }, ({ payload }) => receive(payload?.data))
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          channelRef.current = channel
          setPeerState('connecting'); setPeerError('Aguardando resposta do painel do responsável...')
          const announceHello = () => {
            if (handshakeRef.current) return
            channel.send({ type: 'broadcast', event: 'safe-message', payload: { data: { type: 'hello', time: fmtTime() } } })
          }
          clearInterval(helloIntervalRef.current)
          clearTimeout(connectTimeoutRef.current)
          announceHello()
          helloIntervalRef.current = setInterval(announceHello, 1500)
          connectTimeoutRef.current = setTimeout(() => {
            if (!handshakeRef.current) {
              clearInterval(helloIntervalRef.current)
              helloIntervalRef.current = null
              setConnected(false); setPeerState('error')
              setPeerError('A pulseira entrou na sala, mas não recebeu confirmação do painel. Confira se o painel está aberto com o mesmo código e tente novamente.')
            }
          }, 20000)
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnected(false); setPeerState('error')
          setPeerError('Não foi possível entrar na sala. Confira o código e a conexão com a internet.')
        }
      })
    channelRef.current = channel
  }
  const broadcast = (data) => {
    const channel = channelRef.current
    if (!channel) return false
    channel.send({ type: 'broadcast', event: 'safe-message', payload: { data } })
    return true
  }
  const sendSOS = () => {
    const payload = { type: 'sos', id: Date.now(), time: fmtTime(), location: 'Paulínia, São Paulo — localização demonstrativa' }
    if (connected && broadcast(payload)) {
      setSimulated(true); setAckReceived(false); notify('Alerta SOS enviado ao responsável')
      addEvent({ title: 'Alerta SOS enviado', detail: 'Pedido de ajuda transmitido ao painel', kind: 'danger' })
    } else {
      setPeerError('Pulseira sem conexão. Conecte ao painel antes de acionar o SOS.')
      setPeerState('error'); notify('Não foi possível enviar: pulseira desconectada')
    }
  }
  const acknowledge = () => {
    broadcast({ type: 'ack', time: fmtTime() })
    setEmergency(old => old ? { ...old, acknowledged: true } : old); stopAlarm()
    addEvent({ title: 'Emergência reconhecida', detail: 'Você confirmou o recebimento do alerta', kind: 'ok' })
    notify('Emergência reconhecida')
  }
  const closeEmergency = () => {
    broadcast({ type: 'clear' }); setEmergency(null); stopAlarm()
    addEvent({ title: 'Ocorrência encerrada', detail: 'Atendimento finalizado no painel', kind: 'ok' })
    notify('Ocorrência encerrada')
  }
  const copyRoom = async () => { try { await navigator.clipboard.writeText(roomId); notify('Código copiado! Envie para o simulador.') } catch { notify(`Código da sala: ${roomId}`) } }
  const newRoom = () => { if (connected) { notify('Desconecte a pulseira antes de gerar outro código'); return }; const code = makeRoom(); setRoomId(code); notify('Novo código de pareamento gerado') }
  const enableSound = async () => { try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) { audioRef.current = audioRef.current || new Ctx(); await audioRef.current.resume() }; setSoundEnabled(true); notify('Alarme sonoro ativado') } catch { notify('Seu navegador bloqueou o áudio') } }
  const enableNotifications = async () => { if (!('Notification' in window)) { notify('Notificações não são suportadas neste navegador'); return }; const result = await Notification.requestPermission(); setNotificationEnabled(result === 'granted'); notify(result === 'granted' ? 'Notificações ativadas' : 'Permissão de notificação não concedida') }
  const navItems = [{ id: 'overview', label: 'Visão geral', icon: LayoutDashboard }, { id: 'location', label: 'Localização', icon: MapPin }, { id: 'health', label: 'Saúde', icon: Heart }, { id: 'notifications', label: 'Notificações', icon: Bell }, { id: 'device', label: 'Dispositivos', icon: Watch }, { id: 'settings', label: 'Configurações', icon: Settings }]
  const pageTitle = navItems.find(n => n.id === active)?.label || 'Visão geral'
  const statusText = connected ? 'Conectado' : peerState === 'starting' || peerState === 'connecting' ? 'Conectando' : 'Aguardando pulseira'
  const statusClass = connected ? 'online' : peerState === 'error' ? 'offline' : 'pending'

  if (deviceMode) return <div className="device-page"><header className="device-header"><a className="brand" href="/"><span className="brand-mark"><Shield size={19}/></span><b>safe<span>teen</span></b></a><a href="/" className="back-link">Painel do responsável ↗</a></header><main className="device-main"><div className="eyebrow"><i/> DISPOSITIVO DE DEMONSTRAÇÃO</div><h1>Simulador da <span>pulseira</span></h1><p className="device-intro">Conecte ao painel usando o código de pareamento. Depois, acione o botão SOS para enviar um alerta ao outro computador.</p><section className="watch-card"><div className="watch-top"><div><b>SAFETEEN ONE</b><span className={`connection-line ${connected ? 'online' : ''}`}><i/>{connected ? 'Conectada ao responsável' : 'Aguardando conexão'}</span></div><span className="battery-label"><BatteryFull size={16}/> 94%</span></div><div className="watch-render"><div className="watch-strap"><div className="watch-screen"><ShieldCheck size={34}/><small>SAFE</small></div></div></div><div className="device-metrics"><div><Heart/><b>74 <small>BPM</small></b><span>Batimentos</span></div><div><MapPin/><b>GPS <small>ON</small></b><span>Localização</span></div><div><Bluetooth/><b>BLE <small>ON</small></b><span>Conectividade</span></div></div><button className="sos-button" onClick={sendSOS} disabled={!connected}><Siren size={26}/><b>ACIONAR EMERGÊNCIA</b><small>{connected ? 'Pressione para enviar alerta SOS' : 'Conecte ao painel para habilitar o SOS'}</small></button>{simulated && <div className="sent-confirm"><CheckCheck size={16}/> {ackReceived ? 'O responsável confirmou o recebimento.' : 'Alerta enviado. Aguardando confirmação do responsável.'}</div>}</section><section className="pair-card"><div className="pair-heading"><Radio size={18}/><div><b>Conectar ao painel</b><span>Digite o código exibido no computador do responsável</span></div></div><label>CÓDIGO DE PAREAMENTO</label><input value={roomInput} onChange={e => setRoomInput(e.target.value)} placeholder="Ex.: st-a1b2c3d4"/><button className="pair-button" onClick={connectDevice} disabled={!roomInput.trim() || connected}>{connected ? 'Conectado' : 'Conectar pulseira'}</button><div className={`connection-result ${statusClass}`}><i/>{statusText}</div>{peerError && <p className="error-text">{peerError}</p>}</section><p className="demo-note">Protótipo de apresentação: localização, batimentos e bateria são dados fictícios. O canal SOS é transmitido entre os navegadores pela internet via Supabase Realtime.</p></main>{toast && <div className="toast">{toast}</div>}</div>

  return <div className="app-shell"><aside className={`sidebar ${mobileOpen ? 'show' : ''}`}><a className="brand" href="/"><span className="brand-mark"><Shield size={19}/></span><b>safe<span>teen</span></b></a><div className="side-label">CENTRAL DE PROTEÇÃO</div><nav>{navItems.map(item => <button key={item.id} className={`nav-item ${active === item.id ? 'active' : ''}`} onClick={() => { setActive(item.id); setMobileOpen(false) }}><item.icon size={18}/>{item.label}{item.id === 'notifications' && events.length > 0 && <em>{events.length}</em>}</button>)}</nav><div className="sidebar-bottom"><div className="help-card"><LifeBuoy size={19}/><b>Central de ajuda</b><p>Teste a pulseira e confira o recebimento de alertas.</p><a href="/pulseira">Abrir simulador <ChevronRight size={13}/></a></div><div className="profile"><div className="avatar">AM</div><div><b>André Martins</b><span>Responsável</span></div></div></div></aside>{mobileOpen && <button className="mobile-shade" onClick={() => setMobileOpen(false)} aria-label="Fechar menu"/>}<main className="main-content"><header className="topbar"><button className="mobile-toggle" onClick={() => setMobileOpen(v => !v)}><Menu/></button><div className="crumb">SafeTeen <span>/</span> <b>{pageTitle}</b></div><div className="top-right"><span className={`status-pill ${statusClass}`}><i/>{statusText}</span><button className="top-icon" onClick={() => setActive('notifications')} title="Abrir notificações"><Bell size={18}/>{events.length > 0 && <i/>}</button><div className="top-avatar">AM</div></div></header><div className="page-content"><div className="page-heading"><div><div className="eyebrow">CENTRAL DE MONITORAMENTO · 01 DE DEZEMBRO DE 2026</div><h1>{pageTitle}</h1><p>{active === 'overview' ? 'Acompanhe a segurança e o bem-estar em um só lugar.' : `Gerencie ${pageTitle.toLowerCase()} e acompanhe as informações da pulseira.`}</p></div><div className="heading-actions"><button className={`outline-button ${soundEnabled ? 'chosen' : ''}`} onClick={enableSound}>{soundEnabled ? <Volume2 size={16}/> : <VolumeX size={16}/>} {soundEnabled ? 'Som ativado' : 'Ativar som'}</button><a className="primary-button" href="/pulseira"><Watch size={16}/> Simular pulseira</a></div></div>

{active === 'overview' && <><div className="welcome-strip"><div className="welcome-symbol"><ShieldCheck size={22}/></div><div><b>{connected ? 'Pulseira conectada e sincronizando.' : 'Tudo pronto para iniciar o monitoramento.'}</b><span>{connected ? 'Os dados demonstrativos estão chegando do simulador.' : 'Conecte o simulador para testar o alerta SOS entre computadores.'}</span></div><span className={`welcome-status ${statusClass}`}><i/>{connected ? 'DISPOSITIVO ONLINE' : 'AGUARDANDO CONEXÃO'}</span></div><section className="section-block"><div className="section-heading"><div><h2>Resumo do dispositivo</h2><p>Indicadores demonstrativos da pulseira</p></div></div><div className="stats-grid"><Stat icon={Heart} label="Frequência cardíaca" value={<>{heartRate} <small>BPM</small></>} detail="Monitoramento simulado" color="red"/><Stat icon={MapPin} label="Localização" value="Paulínia, SP" detail="GPS demonstrativo" color="purple"/><Stat icon={BatteryFull} label="Bateria" value={`${battery}%`} detail="Carga simulada" color="green"/><Stat icon={Radio} label="Conectividade" value={connected ? 'Online' : 'Offline'} detail={connected ? 'Canal ativo' : 'Aguardando pareamento'} color="blue"/></div></section><div className="content-grid"><section className="panel"><div className="panel-head"><div><h2>Localização atual</h2><p>Última posição registrada</p></div><button className="small-action" onClick={() => setActive('location')}><LocateFixed size={14}/> Ver mapa</button></div><MapView position={position}/><div className="map-caption"><MapPin size={15}/><div><b>Paulínia, São Paulo</b><span>Localização fictícia para demonstração</span></div></div></section><section className="panel"><div className="panel-head"><div><h2>Frequência cardíaca</h2><p>Variação recente</p></div><span className="tag">AGORA</span></div><div className="heart-current"><b>{heartRate}</b><span>BPM</span><em>● Faixa demonstrativa</em></div><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><AreaChart data={history}><defs><linearGradient id="heartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f16b78" stopOpacity={.25}/><stop offset="100%" stopColor="#f16b78" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#272d38" vertical={false}/><XAxis dataKey="time" tick={{fill:'#858d9c',fontSize:9}} axisLine={false} tickLine={false} interval={3}/><Tooltip contentStyle={{background:'#171c25',border:'1px solid #303744',borderRadius:9,color:'#fff'}} formatter={v => [`${v} BPM`,'Batimentos']}/><Area type="monotone" dataKey="bpm" stroke="#f16b78" strokeWidth={2.5} fill="url(#heartFill)"/></AreaChart></ResponsiveContainer></div><span className="chart-note">Dados simulados para apresentação</span></section></div><div className="content-grid lower-grid"><section className="panel"><div className="panel-head"><div><h2>Pareamento da pulseira</h2><p>Use este código no segundo computador</p></div><span className={`tag ${connected ? 'tag-green' : ''}`}>{connected ? 'CONECTADO' : 'AGUARDANDO'}</span></div><div className="pair-code"><b>{roomId}</b><button onClick={copyRoom}><Copy size={15}/> Copiar</button><button onClick={newRoom} title="Gerar novo código"><RefreshCw size={15}/></button></div><p className="muted-text">No outro computador, abra <b>/pulseira</b>, informe este código e conecte.</p><div className="pair-actions"><button className="small-action" onClick={newRoom}><RefreshCw size={14}/> Gerar outro código</button><button className="small-action" onClick={() => window.open('/pulseira', '_blank')}><Smartphone size={14}/> Abrir simulador</button></div>{peerError && <p className="error-text">{peerError}</p>}</section><section className="panel"><div className="panel-head"><div><h2>Atividade recente</h2><p>Eventos do sistema</p></div><button className="text-link" onClick={() => setActive('notifications')}>Ver histórico</button></div><EventList events={events.slice(0,4)}/></section></div></>}

{active === 'location' && <section className="panel page-panel"><div className="panel-head"><div><h2>Mapa de localização</h2><p>Posição fictícia da pulseira em Paulínia, SP</p></div><button className="small-action" onClick={() => setPosition(DEMO_LOCATION)}><LocateFixed size={14}/> Centralizar</button></div><MapView position={position}/><div className="location-details"><div><MapPin/><span><b>Paulínia, São Paulo</b><small>Coordenadas demonstrativas: {position[0].toFixed(5)}, {position[1].toFixed(5)}</small></span></div><div><Clock3/><span><b>Atualização automática</b><small>{connected ? 'Recebendo dados do simulador' : 'Movimentação local demonstrativa'}</small></span></div></div><p className="muted-text">Este mapa usa OpenStreetMap. A localização exibida é fictícia e não vem de um GPS físico.</p></section>}

{active === 'health' && <><div className="stats-grid health-stats"><Stat icon={Heart} label="Batimentos atuais" value={<>{heartRate} <small>BPM</small></>} detail="Valor simulado" color="red"/><Stat icon={Activity} label="Mínimo demonstrativo" value="62 BPM" detail="Nesta sessão" color="purple"/><Stat icon={Zap} label="Máximo demonstrativo" value="96 BPM" detail="Nesta sessão" color="green"/><Stat icon={Clock3} label="Última leitura" value="Agora" detail="Atualização automática" color="blue"/></div><section className="panel page-panel"><div className="panel-head"><div><h2>Histórico cardíaco</h2><p>Leituras simuladas recebidas do dispositivo</p></div><span className="tag">BPM</span></div><div className="large-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={history}><defs><linearGradient id="healthFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f16b78" stopOpacity={.25}/><stop offset="100%" stopColor="#f16b78" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#272d38" vertical={false}/><XAxis dataKey="time" tick={{fill:'#858d9c',fontSize:10}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:'#171c25',border:'1px solid #303744',borderRadius:9,color:'#fff'}} formatter={v => [`${v} BPM`,'Batimentos']}/><Area type="monotone" dataKey="bpm" stroke="#f16b78" strokeWidth={2.5} fill="url(#healthFill)"/></AreaChart></ResponsiveContainer></div><p className="muted-text">Os valores não são medições médicas e servem exclusivamente para demonstrar a interface.</p></section></>}

{active === 'notifications' && <section className="panel page-panel"><div className="panel-head"><div><h2>Central de notificações</h2><p>{events.length} eventos registrados nesta sessão</p></div><button className="small-action" onClick={() => { setEvents([]); notify('Histórico de notificações limpo') }}>Limpar histórico</button></div><EventList events={events} empty="Nenhuma notificação registrada."/></section>}

{active === 'device' && <section className="panel page-panel"><div className="panel-head"><div><h2>Dispositivos monitorados</h2><p>Gerencie a pulseira vinculada a este painel</p></div><span className={`tag ${connected ? 'tag-green' : ''}`}>{connected ? 'ONLINE' : 'OFFLINE'}</span></div><div className="device-row"><div className="device-symbol"><Watch size={28}/></div><div className="device-description"><b>{deviceName}</b><span>Pulseira inteligente · ID demonstrativo ST-001</span><small><i className={connected ? 'green-dot' : ''}/>{connected ? 'Conectada ao painel' : 'Aguardando pareamento'}</small></div><button className="small-action" onClick={() => window.open('/pulseira','_blank')}>Abrir simulador <ChevronRight size={14}/></button></div><div className="device-settings"><div><span>Conexão</span><b>{connected ? 'Supabase Realtime ativo' : 'Sem conexão'}</b></div><div><span>Bateria</span><b>{battery}%</b></div><div><span>Frequência cardíaca</span><b>{heartRate} BPM</b></div></div><div className="panel-actions"><button className="outline-button" onClick={copyRoom}><Copy size={15}/> Copiar código de pareamento</button><button className="outline-button" onClick={newRoom}><RefreshCw size={15}/> Novo código</button></div></section>}

{active === 'settings' && <section className="panel page-panel"><div className="panel-head"><div><h2>Configurações</h2><p>Preferências do ambiente de demonstração</p></div><Settings size={19}/></div><div className="setting-row"><div><b>Alertas sonoros</b><span>Reproduzir alarme quando chegar um SOS</span></div><button className={`toggle ${soundEnabled ? 'on' : ''}`} onClick={() => soundEnabled ? (setSoundEnabled(false), stopAlarm(), notify('Som desativado')) : enableSound()}><i/></button></div><div className="setting-row"><div><b>Notificações do navegador</b><span>Mostrar notificação mesmo com outra aba ativa</span></div><button className={`toggle ${notificationEnabled ? 'on' : ''}`} onClick={enableNotifications}><i/></button></div><div className="setting-row"><div><b>Dados demonstrativos</b><span>GPS, batimentos e bateria são simulados</span></div><span className="tag tag-green">ATIVO</span></div><div className="setting-row"><div><b>Código da sala</b><span>{roomId}</span></div><button className="small-action" onClick={copyRoom}><Copy size={14}/> Copiar</button></div><div className="setting-row"><div><b>Reiniciar demonstração</b><span>Gera um novo código de conexão</span></div><button className="small-action" onClick={() => { if (!connected) { setEvents([]); setEmergency(null); stopAlarm(); newRoom(); notify('Demonstração reiniciada') } else notify('Desconecte a pulseira antes de reiniciar') }}><RefreshCw size={14}/> Reiniciar</button></div></section>}

<footer className="footer"><span>© 2026 SafeTeen · Tecnologia que cuida.</span><span><i/> Ambiente demonstrativo</span></footer></div></main>{emergency && <div className="modal-backdrop"><div className="emergency-modal"><button className="modal-x" onClick={() => setEmergency(null)}><X/></button><div className="sos-emblem"><Siren size={31}/></div><span className="emergency-kicker">ALERTA DE EMERGÊNCIA</span><h2>Pedido de ajuda recebido</h2><p>A pulseira SafeTeen acionou o botão SOS. Verifique a situação imediatamente.</p><div className="emergency-info"><div><MapPin/><span><small>Localização informada</small><b>{emergency.location}</b></span></div><div><Clock3/><span><small>Horário do acionamento</small><b>{emergency.time}</b></span></div></div>{emergency.acknowledged ? <div className="ack-state"><CheckCheck size={17}/> Emergência reconhecida</div> : <button className="ack-button" onClick={acknowledge}><CheckCheck size={17}/> Reconhecer emergência</button>}<button className="close-emergency" onClick={closeEmergency}><Power size={15}/> Encerrar ocorrência</button><small className="modal-disclaimer">Alerta demonstrativo · Dados fictícios</small></div></div>}{toast && <div className="toast">{toast}</div>}</div>
}
function EventList({ events, empty }) { if (!events.length) return <div className="empty-state"><Bell size={25}/><b>{empty || 'Tudo tranquilo por aqui.'}</b></div>; return <div className="event-list">{events.map(e => <div className="event-row" key={e.id}><div className={`event-symbol ${e.kind}`}>{e.kind === 'danger' ? <AlertTriangle size={16}/> : e.kind === 'ok' ? <Check size={16}/> : <Bell size={16}/>}</div><div className="event-copy"><b>{e.title}</b><span>{e.detail}</span></div><time>{e.time}</time></div>)}</div> }
export default App
