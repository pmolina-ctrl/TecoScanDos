# TecoScanDos: app offline para inventario de unidades

Es una app **nueva y separada** de la TecoScan actual. Tiene otra dirección, otro ícono (con un "2") y guarda sus datos aparte.
La versión vieja (https://pmfoinap-cyber.github.io/TecoScan/) sigue funcionando igual y no se toca.

| | Dirección |
|---|---|
| Versión actual (no se toca) | https://pmfoinap-cyber.github.io/TecoScan/ |
| **Versión nueva** | **https://pmfoinap-cyber.github.io/TecoScanDos/** |

## 1. Publicar en GitHub Pages (una sola vez, desde el navegador)
1. Entrá a https://github.com con la cuenta **pmfoinap-cyber**.
2. Arriba a la derecha: **+ → New repository**.
   - Repository name: **`TecoScanDos`** (exactamente así; es parte de la dirección)
   - Marcá **Public** (GitHub Pages gratis necesita repositorio público)
   - **Create repository**
3. En el repositorio nuevo: **"uploading an existing file"** (o *Add file → Upload files*).
   Arrastrá **todo el contenido de la carpeta `TecoScan_app`**, incluidas las carpetas `lib` e `icons`:
   `index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, `LEEME.md`, `lib/`, `icons/`
   → **Commit changes**.
   > Subí lo que está *dentro* de la carpeta, no la carpeta en sí. `index.html` tiene que quedar en la raíz del repo.
4. **Settings → Pages**:
   - Source: **Deploy from a branch**
   - Branch: **main** / **(root)** → **Save**
5. Esperá 1 o 2 minutos y abrí **https://pmfoinap-cyber.github.io/TecoScanDos/**

> Tiene que abrirse desde **https** (GitHub Pages). Si abrís `index.html` con doble clic (`C:/xampp/...`), la cámara y el modo offline no funcionan.

## 2. Instalar en cada celular (necesita internet solo esta vez)
- **Android (Chrome):** abrir el link → botón **Instalar** (o menú ⋮ → "Instalar app").
- **iPhone/iPad:** abrir el link en **Safari** → Compartir (□↑) → **"Agregar a pantalla de inicio"**.
- La primera vez pide un **código de usuario** (ej. `PM`). Se usa en los NN (`NN-PM-000001`) y en el nombre del archivo. **Cada celular tiene que usar un código distinto.**

Después de instalarla funciona **sin internet**. Los datos quedan guardados en el celular.

## 3. SILaRWeb
Copiá `men_prod_A851.php` junto a `men_prod_A850.php` y agregalo al menú. Muestra la dirección de TecoScanDos y genera el archivo de stock por depósito.
La página A850 (para los TXT de la versión vieja) sigue igual.

## 4. Uso
1. **SILaRWeb → A851**: elegir los depósitos (botones Programación: RBL + RVARI / Expedición: RSC + RSCC) → Descargar archivo.
2. Mandar ese `Stock_....csv` por WhatsApp o mail a los celulares. En el celular: **Cargar stock** → elegir el archivo. En iPhone, primero "Guardar en Archivos".
3. En planta: **+ Nuevo documento** ("Pila Zimmer") → **Escanear** (QR de la etiqueta o código de barras de la ficha de lote), o cargar a mano, o **NN** si el rollo no tiene etiqueta.
   - 🟢 en stock · 🟡 no está en el stock cargado · 🟣 NN. Si una unidad ya fue registrada, la app avisa.
   - Tocando una lectura se pueden cargar crudo, metros u observación, o cambiar un NN por su número real.
4. **Inventario:** avance por depósito, faltantes, no en stock y encontrados.
5. Con señal: **Enviar** → elegir documentos (y opcionalmente "Incluir faltantes") → Compartir por WhatsApp o mail. Los documentos **no se borran**; quedan marcados como enviados.
6. Para empezar otro inventario: **Nuevo inventario (borrar todo)**.

## 5. Archivo que se recibe (`TecoScanDos_<USUARIO>_<fecha>.csv`, separado por `;`, UTF-8)
Primera línea `#TECOSCANDOS;...` (usuario, fecha, stock usado). Columnas:
`TIPO;DOCUMENTO;FECHA_HORA;UNIDAD;CRUDO;DESCRIPCION;METROS;DEPOSITO_STOCK;ESTADO;ORIGEN;OBS;USUARIO`
- TIPO: `LECTURA` o `FALTANTE`
- ESTADO: `EN_STOCK`, `NO_EN_STOCK`, `NN`, `SIN_STOCK_CARGADO`, `FALTANTE`
- ORIGEN: `ESCANEO`, `MANUAL`, `NN`
- OBS: `REPETIDA` si se registró de nuevo una unidad que ya estaba.

## 6. Actualizar la app más adelante
Después de cambiar cualquier archivo, en GitHub (repo TecoScanDos) subí el número de la línea `const CACHE = PREFIX + 'v2.0.0'` de `sw.js` (por ej. `'v2.0.1'`). Los celulares toman la versión nueva la próxima vez que abran la app con señal. Hay que cerrarla y volver a abrirla.

## 7. Cuando se discontinúe la versión vieja
Basta con borrar o archivar el repo `TecoScan` (o dejar en su `index.html` un aviso con el link a TecoScanDos). Esto no afecta a TecoScanDos.
