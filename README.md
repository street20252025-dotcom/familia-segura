# Familia Segura — app (web + Android)

App de comunicación y seguridad familiar. **React + Vite + Firebase**, empaquetada para **Android con Capacitor**. El APK se compila solo en **GitHub Actions** y se publica en *Releases*; la propia app tiene un botón **“Descargar app Android”**.

> El SOS lo inicia **siempre** la propia persona (mantener pulsado). No existe activación remota de micro ni GPS. Emergencias reales: **112**.

---

## 1. Firebase (una vez)

1. Consola de Firebase → crea proyecto (o usa el que ya tienes).
2. **Authentication → Sign-in method →** activa **Anónimo**.
3. **Firestore Database** → crear.
4. **Storage** → empezar.
5. Pega las reglas de `firestore.rules` y `storage.rules` (en cada apartado → pestaña *Reglas* → publicar).
6. **Configuración del proyecto → Tus apps → Web** → copia el `firebaseConfig`.

Pon esas claves de una de estas dos formas:
- **Fácil:** edita `src/firebase.js` y sustituye los `REEMPLAZA_*`.
- **O con secretos** (si no quieres las claves en el repo): añádelas como *Secrets* del repo con estos nombres: `VITE_FB_API_KEY`, `VITE_FB_AUTH_DOMAIN`, `VITE_FB_PROJECT_ID`, `VITE_FB_STORAGE_BUCKET`, `VITE_FB_SENDER_ID`, `VITE_FB_APP_ID`.

## 2. Generar la clave de firma (keystore) — una vez

En tu ordenador (necesitas Java):

```bash
keytool -genkey -v -keystore familia.jks -keyalg RSA -keysize 2048 -validity 10000 -alias familia
```

Te pedirá una contraseña y unos datos. Guarda bien el archivo `familia.jks` y las contraseñas (si los pierdes no podrás actualizar la app firmada con la misma clave).

Conviértelo a texto (base64) para pegarlo como secreto:

```bash
base64 -w0 familia.jks   # Linux
base64 familia.jks        # macOS (sin -w0)
```

## 3. Secretos de GitHub (Settings → Secrets and variables → Actions → New secret)

| Secreto | Qué poner |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | el texto base64 del paso 2 |
| `ANDROID_KEYSTORE_PASSWORD` | la contraseña del keystore |
| `ANDROID_KEY_ALIAS` | `familia` (el alias que pusiste) |
| `ANDROID_KEY_PASSWORD` | la contraseña de la clave (suele ser la misma) |

(Opcional, los `VITE_FB_*` del paso 1 si no editaste `firebase.js`.)

## 4. Compilar

Cada vez que haya un `push` a `main` (o desde la pestaña **Actions → Build Android APK → Run workflow**), se compila el APK firmado y se publica en **Releases**. El botón de la app y este enlace apuntan siempre a la última versión:

```
https://github.com/<usuario>/<repo>/releases/latest/download/familia-segura.apk
```

> Si cambias de usuario/repo, actualiza `APK_URL` en `src/App.jsx`.

## 5. Instalar en Android

Descarga el APK desde ese enlace y ábrelo en el móvil (hay que permitir “instalar apps de orígenes desconocidos”). La primera vez, la app pedirá permiso de **ubicación** y **micrófono** cuando se usen.

---

## Probar la web en local

```bash
npm install
npm run dev
```

## Notas

- La ubicación en Android va por los permisos del sistema; el audio del SOS usa el micrófono del WebView (requiere conceder el permiso). Si en algún móvil el audio en segundo plano falla, se puede pasar a un plugin nativo de grabación — está acotado y es el único punto “delicado” del empaquetado.
- Regenerar `android/` lo hace el propio workflow (`npx cap add android`), por eso esa carpeta no está en el repo.
