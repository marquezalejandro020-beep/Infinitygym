(() => {
  'use strict';

  const EXPECTED_ORIGIN = 'http://127.0.0.1:5173';
  const LOCK_NAME = 'infinity-gym-forma-localstorage-backup-v1';
  const PREFIX = 'forma.';
  const originNode = document.getElementById('origin');
  const inventoryNode = document.getElementById('inventory');
  const keysNode = document.getElementById('keys');
  const button = document.getElementById('capture');
  const statusNode = document.getElementById('status');
  let busy = false;

  function report(message, kind = '') {
    statusNode.textContent = message;
    statusNode.dataset.kind = kind;
  }

  function formaKeys() {
    const result = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null && key.startsWith(PREFIX)) result.push(key);
    }
    return result.sort();
  }

  function readSnapshot() {
    const keys = formaKeys();
    const entries = [];
    for (const key of keys) {
      const value = localStorage.getItem(key);
      if (value === null) throw new Error(`La clave ${key} desapareció durante la lectura.`);
      entries.push([key, value]);
    }
    return { keys, entries };
  }

  function sameSnapshot(before, after) {
    if (before.keys.length !== after.keys.length) return false;
    for (let index = 0; index < before.keys.length; index += 1) {
      if (before.keys[index] !== after.keys[index]) return false;
      if (before.entries[index][1] !== after.entries[index][1]) return false;
    }
    return true;
  }

  function safeTimestamp() {
    return new Date().toISOString().replace(/[:.]/g, '-');
  }

  function formatGuatemala(instant) {
    return new Intl.DateTimeFormat('es-GT', {
      timeZone: 'America/Guatemala', dateStyle: 'full', timeStyle: 'long'
    }).format(instant);
  }

  function hex(buffer) {
    return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function writeNewFile(directory, name, contents, createdNames) {
    const handle = await directory.getFileHandle(name, { create: true });
    // The caller checks for collisions before creating any output. Track each
    // created handle so a later write failure can remove this partial capture.
    createdNames.push(name);
    const writable = await handle.createWritable({ keepExistingData: false });
    try {
      await writable.write(contents);
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch { /* preserve original write error */ }
      throw error;
    }
  }

  async function removePartialFiles(directory, names) {
    const failedNames = [];
    for (const name of [...names].reverse()) {
      try {
        await directory.removeEntry(name);
      } catch {
        failedNames.push(name);
      }
    }
    if (failedNames.length > 0) console.error('No se pudieron eliminar estos archivos parciales del respaldo:', failedNames);
    return failedNames;
  }

  async function performCapture(directory) {
    if (location.origin !== EXPECTED_ORIGIN) throw new Error(`Origen incorrecto. Se esperaba ${EXPECTED_ORIGIN} y se encontró ${location.origin}.`);
    if (!navigator.locks || typeof navigator.locks.request !== 'function') throw new Error('Este navegador no ofrece Web Locks; no se puede garantizar que no haya otra captura simultánea.');
    if (typeof window.showDirectoryPicker !== 'function') throw new Error('Este navegador no ofrece selección segura de carpeta. No se generó ningún archivo.');
    if (!window.crypto?.subtle) throw new Error('Web Crypto no está disponible; no se puede calcular SHA-256.');

    const stamp = safeTimestamp();
    const suffix = crypto.randomUUID();
    const jsonName = `InfinityGym-localStorage-${stamp}-${suffix}.json`;
    const manifestName = `InfinityGym-localStorage-${stamp}-${suffix}.manifest.json`;
    // Do not replace an earlier backup if the generated timestamp collides.
    for (const name of [jsonName, manifestName]) {
      try {
        await directory.getFileHandle(name, { create: false });
        throw new Error(`Ya existe ${name} en la carpeta elegida. No se sobrescribió ningún archivo.`);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Ya existe ')) throw error;
        if (error?.name !== 'NotFoundError') throw error;
      }
    }

    let before;
    try {
      before = readSnapshot();
    } catch (error) {
      throw new Error(`No se pudo leer íntegramente localStorage: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (before.keys.length === 0) throw new Error('No se encontraron claves forma.*. No se generó un respaldo vacío.');
    inventoryNode.textContent = `Capturando ${before.keys.length} claves forma.*…`;

    const capturedAt = new Date();
    const payload = {
      format: 'infinity-gym-localstorage-backup',
      formatVersion: 1,
      capturedAt: capturedAt.toISOString(),
      capturedAtGuatemala: formatGuatemala(capturedAt),
      origin: location.origin,
      keyCount: before.entries.length,
      entries: before.entries
    };
    const jsonText = JSON.stringify(payload, null, 2);
    if (typeof jsonText !== 'string') throw new Error('No se pudo serializar el respaldo JSON.');
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed.entries) || parsed.entries.length !== before.entries.length) throw new Error('El JSON generado no contiene el inventario completo.');
    for (let index = 0; index < before.entries.length; index += 1) {
      if (parsed.entries[index][0] !== before.entries[index][0] || parsed.entries[index][1] !== before.entries[index][1]) {
        throw new Error(`La verificación del JSON no coincide para ${before.entries[index][0]}.`);
      }
    }

    let after;
    try {
      after = readSnapshot();
    } catch (error) {
      throw new Error(`La segunda lectura falló; captura cancelada: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!sameSnapshot(before, after)) throw new Error('El inventario o los valores cambiaron durante la captura. Se canceló la exportación.');

    const jsonBlob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const bytes = await jsonBlob.arrayBuffer();
    const sha256 = hex(await crypto.subtle.digest('SHA-256', bytes));
    const manifest = {
      format: 'infinity-gym-localstorage-backup-manifest',
      formatVersion: 1,
      file: jsonName,
      capturedAt: payload.capturedAt,
      capturedAtGuatemala: payload.capturedAtGuatemala,
      origin: payload.origin,
      keyCount: payload.keyCount,
      sizeBytes: jsonBlob.size,
      sha256
    };
    const manifestText = JSON.stringify(manifest, null, 2);
    // Verify manifest serialization before touching the destination folder.
    const parsedManifest = JSON.parse(manifestText);
    if (parsedManifest.sha256 !== sha256 || parsedManifest.sizeBytes !== jsonBlob.size) throw new Error('No se pudo verificar el manifiesto.');

    const createdNames = [];
    try {
      await writeNewFile(directory, jsonName, jsonBlob, createdNames);
      await writeNewFile(directory, manifestName, new Blob([manifestText], { type: 'application/json;charset=utf-8' }), createdNames);
      const savedFile = await directory.getFileHandle(jsonName).then(handle => handle.getFile());
      const savedBytes = await savedFile.arrayBuffer();
      const savedHash = hex(await crypto.subtle.digest('SHA-256', savedBytes));
      if (savedFile.size !== jsonBlob.size || savedHash !== sha256) throw new Error('La verificación posterior a la escritura falló.');
      const savedPayload = JSON.parse(await savedFile.text());
      if (JSON.stringify(savedPayload.entries) !== JSON.stringify(before.entries)) throw new Error('Los valores escritos no coinciden exactamente con la captura.');
      const savedManifestFile = await directory.getFileHandle(manifestName).then(handle => handle.getFile());
      const savedManifest = JSON.parse(await savedManifestFile.text());
      if (savedManifest.file !== jsonName || savedManifest.sha256 !== sha256 || savedManifest.sizeBytes !== jsonBlob.size || savedManifest.keyCount !== before.keys.length) {
        throw new Error('El manifiesto escrito no coincide con el respaldo.');
      }
      const finalSnapshot = readSnapshot();
      if (!sameSnapshot(before, finalSnapshot)) throw new Error('El inventario o los valores cambiaron antes de finalizar la captura.');
    } catch (error) {
      const remainingFiles = await removePartialFiles(directory, createdNames);
      const cleanupMessage = remainingFiles.length > 0
        ? ` Quedaron archivos parciales pendientes de eliminar: ${remainingFiles.join(', ')}.`
        : ' Se intentó eliminar todos los archivos parciales creados.';
      throw new Error(`No se pudo completar y verificar ambos archivos; la captura no es válida. ${error instanceof Error ? error.message : String(error)}${cleanupMessage}`);
    }

    inventoryNode.textContent = `Respaldo completo: ${before.keys.length} claves.`;
    report(`Respaldo verificado.\nJSON: ${jsonName}\nManifiesto: ${manifestName}\nClaves: ${before.keys.length}\nTamaño JSON: ${jsonBlob.size} bytes\nSHA-256: ${sha256}\n\nGuarda ambos archivos juntos.`, 'success');
  }

  function initialize() {
    originNode.textContent = `Origen de esta página: ${location.origin}`;
    if (location.origin !== EXPECTED_ORIGIN) {
      inventoryNode.textContent = `Herramienta deshabilitada: el origen debe ser exactamente ${EXPECTED_ORIGIN}.`;
      report('No se leyó localStorage: origen no autorizado.', 'error');
      return;
    }
    inventoryNode.textContent = 'El inventario de claves se consultará únicamente después de obtener el bloqueo exclusivo.';
    button.disabled = false;
  }

  button.addEventListener('click', async () => {
    if (busy) return;
    if (location.origin !== EXPECTED_ORIGIN) {
      report(`Respaldo cancelado. Origen incorrecto; se esperaba ${EXPECTED_ORIGIN} y se encontró ${location.origin}.`, 'error');
      return;
    }
    if (!navigator.locks || typeof navigator.locks.request !== 'function') {
      report('Respaldo cancelado. Este navegador no ofrece Web Locks; no se puede garantizar que no haya otra captura simultánea.', 'error');
      return;
    }
    if (typeof window.showDirectoryPicker !== 'function') {
      report('Respaldo cancelado. Este navegador no ofrece selección segura de carpeta.', 'error');
      return;
    }
    if (!window.crypto?.subtle) {
      report('Respaldo cancelado. Web Crypto no está disponible; no se puede calcular SHA-256.', 'error');
      return;
    }

    busy = true;
    button.disabled = true;
    report('Selecciona una carpeta privada fuera del proyecto…');
    try {
      // Call the picker synchronously from the click event, before awaiting
      // anything, so Chrome retains the user's transient activation.
      const directory = await window.showDirectoryPicker({ mode: 'readwrite', id: 'infinity-gym-backup', startIn: 'documents' });
      report('Solicitando exclusión de otras capturas…');
      await navigator.locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async lock => {
        if (!lock) throw new Error('Ya existe otra captura en curso en este origen. No se inició una segunda captura.');
        await performCapture(directory);
      });
    } catch (error) {
      report(`Respaldo cancelado.\n${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      busy = false;
      button.disabled = false;
    }
  });

  initialize();
})();
