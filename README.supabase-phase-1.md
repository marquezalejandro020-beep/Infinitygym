# Supabase: preparación de la etapa 1

## Alcance y límites

- La aplicación sigue usando los repositorios actuales de `localStorage`.
- No se enlazó una instancia hospedada, no se importaron datos y no se creó una cuenta real.
- La configuración local deshabilita registro público y acceso anónimo.
- Se preparó esquema de un solo gimnasio, con alumnos, membresías, pagos, asistencia, evaluaciones, personal, nómina, correcciones, egresos, categorías, recurrencias, notificaciones, perfiles y permisos.
- La migración SQL solo define estructura y políticas; no contiene `seed` de usuarios ni datos de alumnos.

## Creación segura de la cuenta inicial

1. En el proyecto Supabase del propietario, mantener deshabilitados el registro público y los inicios anónimos.
2. En Authentication → Users, el operador propietario invita únicamente al correo autorizado. No crear una página de registro público ni aceptar `role` desde metadatos del cliente.
3. Tras confirmar la invitación por correo, copiar el UUID de ese usuario desde el Dashboard.
4. Como operador confiable del proyecto, ejecutar en SQL Editor: `select private.bootstrap_first_owner('<UUID-confirmado>'::uuid);`.
5. La función valida que el usuario exista y tenga email confirmado, solo funciona cuando todavía no hay propietario, y no es ejecutable por `anon`, `authenticated` ni `service_role`. El índice único en el rol `owner` aporta una segunda barrera.
6. Proteger el acceso al Dashboard y activar MFA. Nunca colocar claves secretas o `service_role` en el navegador.

No se crea ningún usuario, contraseña o propietario automáticamente. La administración/invitación de otras cuentas se implementará posteriormente mediante un flujo confiable.

## Roles, RLS y datos sensibles

- `owner`: acceso completo; su asignación inicial solo se realiza mediante el procedimiento confiable anterior.
- `admin` y `reception`: sin permisos implícitos; el propietario asignará permisos específicos.
- `permission_catalog` lista permisos por módulo y acción. Solo el propietario puede asignar roles o conceder permisos; una cuenta admin no puede elevar sus propios privilegios.
- Las políticas RLS consultan la función privada `private.has_permission()`; las tablas de roles no se escriben desde el cliente en esta etapa.
- DPI/contactos de emergencia, datos personales del personal y compensaciones están en tablas separadas.
- Pagos, eventos de membresía, asistencias y correcciones/liquidaciones de nómina no tienen permiso de sobrescritura o borrado para clientes autenticados.

## Detección de ediciones desactualizadas

Las tablas editables incluyen una columna `version`, incrementada por un trigger de base de datos. La primera operación implementada es `public.update_student_if_version(id, expected_version, patch)`: toma bloqueo de fila, verifica permiso y versión, actualiza solo campos permitidos, y devuelve `updated`, `conflict`, `forbidden` o `not_found`. El permiso de UPDATE directo a `students` se revoca, de modo que el cliente no puede eludir la comparación. La futura interfaz deberá enviar la versión que leyó y mostrar conflicto para que la persona recargue o revise los cambios.

Las otras entidades quedan con versión en el esquema, pero se mantiene bloqueada su edición directa hasta agregar sus RPC compare-and-update y pruebas equivalentes en la etapa que conecte sus formularios.

## Nómina y egresos

El esquema reserva una liquidación relacionada a cada corrección de nómina y campos de origen únicos en egresos. La automatización transaccional nómina-egresos y el registro contable de recuperaciones no se activan en esta etapa; se implementarán cuando se desarrolle el flujo funcional del módulo.

## Pruebas

`supabase/tests/initial_security_test.sql` contiene pruebas pgTAP de estructura, bootstrap de propietario, límites de recepción, permisos y el caso de actualización optimista: primera escritura con versión leída y segunda escritura con esa versión antigua. El entorno actual no trae Supabase CLI, Docker/Podman ni PostgreSQL; por eso las pruebas SQL están preparadas pero no se pudieron ejecutar aquí.

## Resguardo

La carpeta no contiene repositorio Git, así que no fue posible crear rama. Los cambios de esta etapa son archivos nuevos bajo `supabase/` y este documento; no se reemplazó código existente ni almacenamiento. Para revertir esta preparación basta con retirar únicamente esos nuevos archivos, una vez que el usuario lo solicite.
