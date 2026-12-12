import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { validateMovement, type MovementInput, type Product } from '@ferrecontrol/domain';
import { addBarcode, canonicalBase, conflictMessage, storageKeyForBase, syncQueue, type CountRow } from './inventory.mjs';

type Stored = { queue: MovementInput[]; catalog: Product[]; count: CountRow[]; conflict: boolean; conflictMessage?: string };
const initial: Stored = { queue: [], catalog: [], count: [], conflict: false };
const legacyKey = '@ferrecontrol/inventario';

export default function App() {
  const [data, setData] = useState<Stored>(initial);
  const dataRef = useRef(data);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [legacyData, setLegacyData] = useState(false);
  const storageKeyRef = useRef('');
  const [base, setBase] = useState('http://10.0.2.2:3000');
  const [key, setKey] = useState('');
  const [session, setSession] = useState(false);
  const [message, setMessage] = useState('');
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [armed, setArmed] = useState(true);
  const armedRef = useRef(true);
  const [productId, setProductId] = useState('');
  const [tipo, setTipo] = useState<MovementInput['tipo']>('entrada');
  const [cantidad, setCantidad] = useState('1');
  const [lote, setLote] = useState('');

  useEffect(() => { AsyncStorage.getItem(legacyKey).then(raw => {
    setLegacyData(raw !== null); setReady(true);
  }).catch(() => setMessage('No se pudo comprobar el inventario anterior.')); }, []);

  const save = useCallback(async (next: Stored) => {
    await AsyncStorage.setItem(storageKeyRef.current, JSON.stringify(next));
    dataRef.current = next; setData(next);
  }, []);
  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    const response = await fetch(`${canonicalBase(base)}/api${path}`, {
      ...options, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw Object.assign(new Error(body.message || `Error ${response.status}`), { status: response.status, code: body.code });
    }
    return response.json();
  }, [base, key]);
  const synchronize = useCallback(async () => {
    if (!ready || !session || busyRef.current || dataRef.current.conflict) return;
    busyRef.current = true; setBusy(true);
    try {
      const result = await syncQueue(() => dataRef.current.queue,
        async queue => save({ ...dataRef.current, queue }),
        async movement => { await request('/movimientos', { method: 'POST', body: JSON.stringify(movement) }); });
      if (result.conflict) {
        const detail = conflictMessage(result.error as { code?: string; message?: string });
        await save({ ...dataRef.current, conflict: true, conflictMessage: detail });
        setMessage(detail);
      } else if (result.error) setMessage(`Sin sincronizar: ${(result.error as Error).message}`);
      else {
        const catalog = await request('/productos') as Product[];
        await save({ ...dataRef.current, catalog });
        setMessage('Inventario sincronizado.');
      }
    } catch (error) { setMessage(`No se pudo sincronizar: ${(error as Error).message}`); }
    finally { busyRef.current = false; setBusy(false); }
  }, [ready, session, request, save]);
  useEffect(() => {
    if (!session || !ready) return;
    const unsubscribe = NetInfo.addEventListener(state => { if (state.isConnected && state.isInternetReachable !== false) void synchronize(); });
    return unsubscribe;
  }, [session, ready, synchronize]);

  async function signIn() {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const canonical = canonicalBase(base);
      const storageKey = storageKeyForBase(canonical);
      const raw = await AsyncStorage.getItem(storageKey);
      const stored = raw ? JSON.parse(raw) as Stored : initial;
      await request('/session');
      storageKeyRef.current = storageKey;
      dataRef.current = stored; setData(stored); setProductId('');
      setBase(canonical); setSession(true); setMessage('Sesión iniciada.');
    } catch (error) { setMessage(`No se pudo iniciar sesión: ${(error as Error).message}`); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function enqueue() {
    if (busyRef.current) return;
    const validation = validateMovement({ id: Crypto.randomUUID(), productoId: productId, tipo, cantidad: Number(cantidad), lote });
    if (!validation.ok) { setMessage(Object.values(validation.errors).join(' ')); return; }
    busyRef.current = true; setBusy(true);
    try { await save({ ...dataRef.current, queue: [...dataRef.current.queue, validation.data] }); setMessage('Movimiento guardado en la cola.'); }
    catch { setMessage('No se pudo guardar el movimiento.'); }
    finally { busyRef.current = false; setBusy(false); }
    void synchronize();
  }
  async function resolveConflict() {
    if (busyRef.current || !dataRef.current.conflict) return;
    busyRef.current = true; setBusy(true);
    try { await save({ ...dataRef.current, queue: dataRef.current.queue.slice(1), conflict: false, conflictMessage: undefined }); setMessage('Movimiento conflictivo descartado por el operador.'); }
    catch { setMessage('No se pudo resolver el conflicto.'); }
    finally { busyRef.current = false; setBusy(false); }
    void synchronize();
  }
  async function scan(barcode: string) {
    if (!armedRef.current || busyRef.current) return;
    armedRef.current = false; setArmed(false); busyRef.current = true; setBusy(true);
    try {
      const count = addBarcode(dataRef.current.count, dataRef.current.catalog, barcode);
      if (count === dataRef.current.count) setMessage('Código no encontrado en el catálogo.');
      else { await save({ ...dataRef.current, count }); setMessage('Producto agregado al conteo.'); }
    } catch { setMessage('No se pudo guardar el conteo.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }} keyboardShouldPersistTaps="handled">
    <Text style={{ fontSize: 24, fontWeight: 'bold' }}>FerreControl · Almacén</Text>
    <Text>{message}</Text>
    {legacyData && <Text>Hay datos anteriores sin servidor identificado. Se conservan sin modificar y no se muestran ni sincronizan para evitar asignarlos a un servidor incorrecto.</Text>}
    {!session ? <View style={{ gap: 8 }}>
      <Text>Dirección de la API (usá TLS fuera de una red de desarrollo confiable)</Text>
      <TextInput value={base} onChangeText={setBase} autoCapitalize="none" accessibilityLabel="Dirección de la API" />
      <Text>Clave de operador o administrador</Text>
      <TextInput value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" accessibilityLabel="Clave" />
      <Button title="Iniciar sesión" onPress={() => void signIn()} disabled={!ready || !key || busy} />
    </View> : <>
      <Button title="Cerrar sesión" onPress={() => { setSession(false); setKey(''); }} disabled={busy} />
      <Button title="Sincronizar y actualizar catálogo" onPress={() => void synchronize()} disabled={busy || data.conflict} />
      <Text style={{ fontWeight: 'bold' }}>Pendientes: {data.queue.length}</Text>
      {data.queue.map((item, i) => <Text key={item.id}>{i + 1}. {item.tipo} · {item.productoId} · {item.cantidad} · lote {item.lote}</Text>)}
      {data.conflict && <View><Text>{data.conflictMessage || 'Conflicto en el primer movimiento.'}</Text><Button title="Descartar movimiento conflictivo" onPress={() => void resolveConflict()} disabled={busy} /></View>}
      <Text style={{ fontWeight: 'bold' }}>Catálogo</Text>
      {data.catalog.map(product => <View key={product.id}><Text>{product.nombre} · {product.sku} · stock {product.stockActual}{product.stockActual <= product.stockMinimo ? ' · ALERTA' : ''}</Text><Button title="Seleccionar" onPress={() => setProductId(product.id)} /></View>)}
      <Text>Producto seleccionado: {data.catalog.find(p => p.id === productId)?.nombre || 'ninguno'}</Text>
      <Text>Tipo: {tipo}</Text>
      {(['entrada', 'salida', 'venta', 'merma'] as const).map(value => <Button key={value} title={value} onPress={() => setTipo(value)} />)}
      <TextInput value={cantidad} onChangeText={setCantidad} keyboardType="number-pad" placeholder="Cantidad" accessibilityLabel="Cantidad" />
      <TextInput value={lote} onChangeText={setLote} placeholder="Lote" accessibilityLabel="Lote" />
      <Button title="Registrar movimiento" onPress={() => void enqueue()} disabled={busy} />
      <Text style={{ fontWeight: 'bold' }}>Conteo físico</Text>
      {data.count.map(row => <Text key={row.product.id}>{row.product.nombre}: {row.cantidad}</Text>)}
      <Button title="Limpiar conteo" onPress={() => { if (!busyRef.current) { busyRef.current = true; setBusy(true); void save({ ...dataRef.current, count: [] }).catch(() => setMessage('No se pudo limpiar el conteo.')).finally(() => { busyRef.current = false; setBusy(false); }); } }} disabled={busy} />
      {!permission?.granted ? <Button title="Permitir cámara" onPress={() => void requestPermission()} /> : <Button title={scanning ? 'Cerrar cámara' : 'Abrir cámara'} onPress={() => { setScanning(!scanning); armedRef.current = true; setArmed(true); }} />}
      {permission?.granted && scanning && <><CameraView style={{ height: 250 }} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'] }} onBarcodeScanned={armed ? result => void scan(result.data) : undefined} /><Button title="Escanear siguiente" onPress={() => { armedRef.current = true; setArmed(true); }} disabled={armed || busy} /></>}
    </>}
  </ScrollView>;
}
