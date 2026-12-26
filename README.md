# La Providencia

Mapa satelital interactivo del campo, con los 21 potreros y sus alquileres.

- Tocás un potrero y ves su superficie, el arrendatario, la cantidad de vacunos, las fechas del contrato y cuánto tiempo le queda.
- Colores en el mapa: **gris** = libre, **verde** = alquilado, **amarillo** = vence en 30 días o menos.
- Arriba se muestran los totales: superficie, hectáreas alquiladas, vacunos y contratos por vencer.
- Cada potrero guarda su historial de contratos y tiene un campo de notas.
- "Ajustar límites" permite mover los vértices de un potrero si el contorno no coincide con el plano.

Es un sitio estático (HTML + JavaScript, sin compilar) que usa Supabase como base de datos.

## Estructura

```
index.html            página
css/styles.css        estilos
js/app.js             mapa, panel y formularios
js/store.js           acceso a datos (Supabase o modo demo)
js/config.js          URL y clave de Supabase
data/potreros.json    contornos y superficies de los potreros (para el modo demo)
supabase/schema.sql   tablas, seguridad y carga inicial de los 21 potreros
mapa.jpg              imagen satelital
```

## Probar en tu computadora

Mientras `js/config.js` no tenga los datos de Supabase, la app funciona en **modo demo**: los datos se guardan solo en ese navegador.

```
python -m http.server 5173
```

Después abrí http://localhost:5173. Hace falta un servidor; abrir `index.html` con doble clic no funciona.

## Configurar Supabase

1. Creá un proyecto en https://supabase.com.
2. Entrá a **SQL Editor → New query**, pegá todo el contenido de `supabase/schema.sql` y tocá **Run**.
3. En **Authentication → Users → Add user**, creá el usuario o los usuarios que van a usar la app (email y contraseña).
4. En **Authentication → Sign In / Providers**, desactivá **Allow new users to sign up** para que nadie más pueda registrarse.
5. En **Project Settings → API**, copiá la *Project URL* y la *anon public key* y pegalas en `js/config.js`.

La *anon key* puede estar en el código sin problema: las políticas RLS hacen que solo los usuarios logueados puedan leer y modificar datos.

## Publicar en Vercel

1. Subí el repo a GitHub (`git push`).
2. En https://vercel.com, elegí **Add New → Project** e importá el repo `La-Providencia-`.
3. En Framework Preset elegí **Other**. No hace falta comando de build ni carpeta de salida.
4. Tocá **Deploy**. Cada `git push` vuelve a publicar el sitio.

## Corregir los límites del mapa

Los contornos se trazaron a mano sobre la foto del plano, así que pueden tener pequeñas diferencias. Para corregir uno: seleccioná el potrero, tocá **Ajustar límites**, arrastrá los vértices (con los puntos blancos agregás uno nuevo, con doble clic sobre un vértice lo borrás) y tocá **Guardar límites**.

Las superficies (ha) son las del plano; no se calculan a partir del dibujo.
