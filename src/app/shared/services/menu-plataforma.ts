// D-854: menú de plataforma del Super Administrador de Julsmind.
//
// La sesión de plataforma (rol «Super Administrador» y empresa Julsmind, `esPlataformaKatuq`) tiene dos modos:
//  - «katuq» (por defecto): solo las herramientas para administrar Katuq (este menú);
//  - «comercio»: el menú de comercio de siempre, para operar Julsmind como empresa.
// El menú es solo navegación: cada pantalla y el servidor siguen exigiendo sus permisos. Un enlace solo se
// dibuja si la ruta lo deja abrir (`NavService.pantallaPermitida`). Funciones puras (se prueban con node --test).
import type { Menu } from './nav.service';
import { hashCorreo } from '../components/sidebar/menu-modo';

export type ModoPlataforma = 'katuq' | 'comercio';

/** Clave del navegador: `{ [hashDelCorreo]: 'katuq' | 'comercio' }`. */
export const CLAVE_MODO_PLATAFORMA = 'katuqMenuPlataforma';

export interface AlmacenModo {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
}

function leerObjeto(almacen: AlmacenModo): Record<string, ModoPlataforma> {
  try {
    const objeto = JSON.parse(almacen.getItem(CLAVE_MODO_PLATAFORMA) || '{}');
    return objeto && typeof objeto === 'object' && !Array.isArray(objeto) ? objeto : {};
  } catch {
    return {};
  }
}

/** El modo guardado de esta persona; si nunca eligió, «katuq». */
export function leerModoPlataforma(almacen: AlmacenModo, correo: string | undefined | null): ModoPlataforma {
  return leerObjeto(almacen)[hashCorreo(correo)] === 'comercio' ? 'comercio' : 'katuq';
}

export function guardarModoPlataforma(almacen: AlmacenModo, correo: string | undefined | null, modo: ModoPlataforma): void {
  try {
    const objeto = leerObjeto(almacen);
    objeto[hashCorreo(correo)] = modo;
    almacen.setItem(CLAVE_MODO_PLATAFORMA, JSON.stringify(objeto));
  } catch {
    // Sin almacenamiento (ventana privada): el modo dura lo que dure la página.
  }
}

/** Ruta de llegada del modo Katuq. */
export const INICIO_PLATAFORMA = '/plataforma/resumen';

/**
 * El menú de plataforma completo, sin filtrar. Sigue las reglas de D-546 (ids estables, ícono Tabler único,
 * máximo 3 niveles, nombres cortos). Las pantallas ya existían; aquí solo se ordenan.
 */
export function menuPlataformaCompleto(): Menu[] {
  return [
    { headTitle1: 'Plataforma', id: 'katuq-seccion-plataforma', menuIcon: 'adjustments' },
    { id: 'katuq-resumen', title: 'Resumen', menuIcon: 'chart-pie', icon: 'pie-chart', type: 'link', path: INICIO_PLATAFORMA },
    {
      id: 'katuq-comercios',
      title: 'Comercios',
      menuIcon: 'building',
      icon: 'briefcase',
      type: 'sub',
      active: false,
      children: [
        { path: '/plataforma/comercios', title: 'Listado', type: 'link', icon: 'list' },
        // D-856: plan, estado, bloqueo y datos de cada comercio (lo que antes era la consola de `/empresas`).
        { path: '/plataforma/cuentas', title: 'Cuentas y planes', type: 'link', icon: 'sliders' },
        { path: '/plataforma/tendencias', title: 'Tendencias', type: 'link', icon: 'trending-up' },
        { path: '/plataforma/segmentos', title: 'Segmentos', type: 'link', icon: 'layers' },
        { path: '/plataforma/adopcion', title: 'Adopción', type: 'link', icon: 'check-circle' },
        { path: '/plataforma/calidad', title: 'Calidad de datos', type: 'link', icon: 'shield' },
      ],
    },
    {
      id: 'katuq-dinero',
      title: 'Dinero',
      menuIcon: 'cash',
      icon: 'dollar-sign',
      type: 'sub',
      active: false,
      children: [
        { path: '/plataforma/cobros', title: 'Cobros', type: 'link', icon: 'dollar-sign' },
        { path: '/plataforma/cobros-del-mes', title: 'Cobros del mes', type: 'link', icon: 'calendar' },
        // D-711: las membresías por enviar a la DIAN salen dentro de Facturación electrónica.
        { path: 'facturacion-electronica', title: 'Facturas DIAN', type: 'link', icon: 'file-text' },
      ],
    },

    { headTitle1: 'Crecimiento', id: 'katuq-seccion-crecimiento', menuIcon: 'rocket' },
    {
      id: 'katuq-pauta',
      title: 'Pauta',
      menuIcon: 'target-arrow',
      icon: 'target',
      type: 'sub',
      active: false,
      children: [
        { path: '/marketing/pauta', title: 'Embudo', type: 'link', icon: 'filter' },
        { path: '/plataforma/registros-pauta', title: 'Registros por campaña', type: 'link', icon: 'user-plus' },
      ],
    },
    {
      id: 'katuq-campanas',
      title: 'Campañas',
      menuIcon: 'speakerphone',
      icon: 'send',
      type: 'sub',
      active: false,
      children: [
        { path: 'superadmin/campanas', title: 'Registro', previousTitle: 'Campañas de registro', type: 'link', icon: 'gift' },
        { path: '/marketing/campanas/app', title: 'App móvil', previousTitle: 'Campañas app', type: 'link', icon: 'bell' },
      ],
    },
    // CRM híbrido: en la sesión de Julsmind, los prospectos son los comercios que pueden llegar a Katuq.
    { id: 'katuq-prospectos', title: 'Prospectos', menuIcon: 'briefcase', icon: 'briefcase', type: 'link', path: 'crm/list' },
    // Cómo van los sitios web que arman los comercios con el constructor (ticket 1246).
    { id: 'katuq-sitios', title: 'Sitios web', menuIcon: 'world-www', icon: 'globe', type: 'link', path: '/plataforma/sitios-web' },

    { headTitle1: 'Operación', id: 'katuq-seccion-operacion', menuIcon: 'settings-automation' },
    { id: 'katuq-en-vivo', title: 'Katuq en vivo', menuIcon: 'live-view', icon: 'globe', type: 'link', path: 'en-vivo/katuq' },
    // Ticket 1750: los tickets de soporte, que solo se abrían desde el botón flotante.
    { id: 'katuq-soporte', title: 'Soporte', previousTitle: 'Mis tickets', menuIcon: 'messages', icon: 'life-buoy', type: 'link', path: 'misTickets' },
    { id: 'katuq-mensajeros', title: 'Mensajeros independientes', menuIcon: 'users', icon: 'users', type: 'link', path: 'mensajeros-independientes' },
    { id: 'katuq-ayuda', title: 'Centro de ayuda', menuIcon: 'notes', icon: 'book', type: 'link', path: 'centro-de-ayuda/administrar' },

    { headTitle1: 'Equipo', id: 'katuq-seccion-equipo', menuIcon: 'users' },
    { id: 'katuq-usuarios', title: 'Usuarios', menuIcon: 'user-edit', icon: 'users', type: 'link', path: 'usuarios' },
    { id: 'katuq-roles', title: 'Roles y permisos', menuIcon: 'shield-lock', icon: 'lock', type: 'link', path: 'rol' },
  ];
}

/**
 * El menú de plataforma que se dibuja: cada enlace pasa solo si `permitido(ruta)` (lo que la pantalla deja
 * abrir); un grupo sin hijos y una sección sin entradas no se dibujan.
 */
export function filtrarMenuPlataforma(menu: Menu[], permitido: (ruta: string) => boolean): Menu[] {
  const pasan: Menu[] = [];
  for (const item of menu) {
    if (item.headTitle1) { pasan.push({ ...item }); continue; }
    if (item.children) {
      const hijos = item.children.filter((hijo) => !!hijo.path && permitido(hijo.path));
      if (hijos.length) pasan.push({ ...item, children: hijos });
      continue;
    }
    if (item.path && permitido(item.path)) pasan.push({ ...item });
  }
  // Secciones vacías fuera.
  return pasan.filter((item, i) => {
    if (!item.headTitle1) return true;
    const siguiente = pasan[i + 1];
    return !!siguiente && !siguiente.headTitle1;
  });
}
