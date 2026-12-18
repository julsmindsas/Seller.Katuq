'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const rxjs = require('rxjs');
const operators = require('rxjs/operators');
const root = path.resolve(__dirname, '../..');

function pureModule(file, extra = {}) {
  const context = { exports: {}, ...extra };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return context.exports;
}

/**
 * Ejecuta NavService real; simula transporte/almacenamiento, no las reglas de rol.
 * Opciones: `user`, `paths` (rutas autorizadas), `flags` (banderas de la empresa encendidas, por nombre),
 * `dropshipping` (el módulo habilitado en la sesión) y `nps` (el NPS lo prende la bandera `npsModulo`).
 * D-854: `modoPlataforma` ('katuq' | 'comercio') es el modo guardado del Super Administrador de Julsmind; sin él,
 * 'comercio', para que las pruebas de siempre sigan midiendo el menú de comercio.
 */
function fixture(width, options = {}) {
  const filename = path.join(root, 'src/app/shared/services/nav.service.ts');
  const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
  const service = source.statements.find(ts.isClassDeclaration);
  const viewport = new EventTarget();
  viewport.innerWidth = width;
  const usuario = options.user || { rol: 'Vendedor', company: 'QA' };
  const menuModo = pureModule('src/app/shared/components/sidebar/menu-modo.ts');
  const menuPlataforma = pureModule('src/app/shared/services/menu-plataforma.ts', { require: () => menuModo });
  const storage = new Map(Object.entries({
    user: JSON.stringify(usuario),
    authorizedMenuItems: JSON.stringify(options.paths || []),
    [menuPlataforma.CLAVE_MODO_PLATAFORMA]: JSON.stringify({ [menuModo.hashCorreo(usuario.email)]: options.modoPlataforma || 'comercio' }),
  }));
  const futureFile = 'src/app/shared/data/future-message-channels.ts';
  const context = {
    exports: {}, ...rxjs, ...operators,
    ...pureModule('src/app/shared/utils/roles.ts'),
    // D-700: el menú lee de aquí si el enlace de Plataforma está encendido.
    ...pureModule('src/app/components/plataforma/plataforma.enlace.ts'),
    ...(fs.existsSync(path.join(root, futureFile)) ? pureModule(futureFile) : {}),
    ...menuPlataforma,
    // D-854: la misma regla de `modules/marketing/guards/plataforma.guard.ts`.
    esPlataformaKatuq: () => {
      const user = JSON.parse(storage.get('user') || '{}');
      return user.rol === 'Super Administrador' && String(user.company || '').trim().toLowerCase() === 'julsmind';
    },
    Injectable: () => target => target,
    window: viewport,
    dropshippingHabilitadoEnLaSesion: () => !!options.dropshipping,
    npsDisponible: (company, banderaPrendida) => String(company || '').trim().toLowerCase() === 'julsmind' || !!banderaPrendida,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
  };
  vm.runInNewContext(ts.transpileModule(service.getText(source), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true },
  }).outputText, context);
  const events = new rxjs.Subject();
  const nav = new context.exports.NavService(
    { events }, { refreshCart: () => rxjs.of([]) },
    { deepClone: value => JSON.parse(JSON.stringify(value)) },
    { isEnabled: key => !!options.flags?.[key], isEnabled$: key => rxjs.of(!!options.flags?.[key]) },
    { companyInformation$: rxjs.of(null) },
  );
  return { nav, events, viewport, storage };
}

module.exports = { fixture };
