require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const Stripe = require('stripe');
const pool = require('./db');

const app = express();
const port = Number(process.env.PORT || 3000);
const currency = (process.env.STRIPE_CURRENCY || 'mxn').toLowerCase();
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5500').replace(/\/+$/, '');
const allowedOrigin = new URL(frontendUrl).origin;

let stripeClient;

function getStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || !secretKey.startsWith('sk_test_')) {
    const error = new Error('Configura STRIPE_SECRET_KEY con una clave secreta de pruebas sk_test_.');
    error.status = 503;
    throw error;
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey);
  }

  return stripeClient;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function positiveInteger(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function priceToCents(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
}

function centsToDecimal(cents) {
  return (cents / 100).toFixed(2);
}

function rollbackAndRespond(connection, res, status, message) {
  return connection.rollback().then(() => res.status(status).json({ error: message }));
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", 'data:', 'https://images.unsplash.com'],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com']
    }
  }
}));
app.use(cors({ origin: allowedOrigin }));

app.post('/api/webhook', express.raw({ type: 'application/json' }), asyncHandler(async (req, res) => {
  const signingSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signingSecret) {
    return res.status(503).json({ error: 'Configura STRIPE_WEBHOOK_SECRET para habilitar el webhook.' });
  }

  let stripe;
  try {
    stripe = getStripeClient();
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      signingSecret
    );
  } catch (error) {
    console.error('Firma de webhook inválida:', error.message);
    return res.status(400).json({ error: 'Firma de webhook inválida.' });
  }

  if (event.type === 'checkout.session.expired') {
    const expiredSession = event.data.object;
    const expiredOrderId = positiveInteger(
      expiredSession.metadata && expiredSession.metadata.pedidoId
    );
    if (!expiredOrderId) {
      console.error('La sesión expirada no incluye un pedido válido:', expiredSession.id);
      return res.status(400).json({ error: 'La sesión no contiene un pedido válido.' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [orders] = await connection.execute(
        'SELECT id, estado, stripe_session_id FROM pedidos WHERE id = ? FOR UPDATE',
        [expiredOrderId]
      );
      if (orders.length === 0) {
        return await rollbackAndRespond(connection, res, 404, 'Pedido no encontrado.');
      }
      if (orders[0].stripe_session_id !== expiredSession.id) {
        return await rollbackAndRespond(connection, res, 400, 'La sesión no corresponde al pedido.');
      }

      if (orders[0].estado === 'pendiente') {
        await connection.execute(
          "UPDATE pedidos SET estado = 'cancelado' WHERE id = ? AND estado = 'pendiente'",
          [expiredOrderId]
        );
      }
      const estado = orders[0].estado === 'pendiente' ? 'cancelado' : orders[0].estado;
      await connection.commit();
      return res.json({ received: true, pedidoId: expiredOrderId, estado });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  if (event.type !== 'checkout.session.completed') {
    return res.json({ received: true });
  }

  const session = event.data.object;
  if (session.payment_status !== 'paid') {
    return res.json({ received: true, paid: false });
  }

  const orderId = positiveInteger(session.metadata && session.metadata.pedidoId);
  if (!orderId) {
    console.error('La sesión completada no incluye un pedido válido:', session.id);
    return res.status(400).json({ error: 'La sesión no contiene un pedido válido.' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orders] = await connection.execute(
      'SELECT id, total, estado, stripe_session_id FROM pedidos WHERE id = ? FOR UPDATE',
      [orderId]
    );
    if (orders.length === 0) {
      return await rollbackAndRespond(connection, res, 404, 'Pedido no encontrado.');
    }

    const order = orders[0];
    if (order.stripe_session_id !== session.id) {
      return await rollbackAndRespond(connection, res, 400, 'La sesión no corresponde al pedido.');
    }
    if (order.estado === 'pagado') {
      await connection.commit();
      return res.json({ received: true, alreadyProcessed: true });
    }
    if (order.estado !== 'pendiente') {
      return await rollbackAndRespond(connection, res, 409, 'El pedido ya no está pendiente.');
    }

    const expectedAmount = priceToCents(order.total);
    if (session.amount_total !== expectedAmount || session.currency !== currency) {
      console.error('El importe o la moneda de Stripe no coinciden con el pedido:', order.id);
      return await rollbackAndRespond(connection, res, 400, 'El importe o la moneda no coinciden.');
    }

    const [details] = await connection.execute(
      `SELECT dp.variante_id, dp.cantidad, vp.stock
       FROM detalle_pedido dp
       INNER JOIN variantes_producto vp ON vp.id = dp.variante_id
       WHERE dp.pedido_id = ?
       FOR UPDATE`,
      [orderId]
    );
    if (details.length === 0) {
      console.error('El pedido no tiene detalle:', order.id);
      return await rollbackAndRespond(connection, res, 409, 'El pedido no tiene productos.');
    }

    for (const detail of details) {
      if (detail.stock < detail.cantidad) {
        console.error('Stock insuficiente al confirmar el pedido:', order.id, detail.variante_id);
        return await rollbackAndRespond(connection, res, 500, 'No hay stock suficiente para completar el pedido.');
      }

      const [result] = await connection.execute(
        'UPDATE variantes_producto SET stock = stock - ? WHERE id = ? AND stock >= ?',
        [detail.cantidad, detail.variante_id, detail.cantidad]
      );
      if (result.affectedRows !== 1) {
        throw new Error(`No se pudo descontar el stock de la variante ${detail.variante_id}.`);
      }
    }

    await connection.execute(
      "UPDATE pedidos SET estado = 'pagado' WHERE id = ? AND estado = 'pendiente'",
      [orderId]
    );
    await connection.commit();
    return res.json({ received: true, pedidoId: orderId, estado: 'pagado' });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/productos', asyncHandler(async (req, res) => {
  const rawPage = req.query.page === undefined ? '1' : req.query.page;
  const rawLimit = req.query.limit === undefined ? '8' : req.query.limit;
  const page = positiveInteger(rawPage);
  const limit = positiveInteger(rawLimit);

  if (!page || !limit || limit > 100) {
    return res.status(400).json({ error: 'page debe ser positivo y limit debe estar entre 1 y 100.' });
  }

  const search = typeof req.query.busqueda === 'string'
    ? req.query.busqueda.trim()
    : typeof req.query.q === 'string'
      ? req.query.q.trim()
      : '';
  const category = typeof req.query.categoria === 'string' ? req.query.categoria.trim() : '';

  if (search.length > 100 || category.length > 100) {
    return res.status(400).json({ error: 'La búsqueda o categoría excede el máximo de 100 caracteres.' });
  }

  const sortOptions = {
    precio_asc: 'p.precio ASC, p.id ASC',
    precio_desc: 'p.precio DESC, p.id DESC',
    nombre_asc: 'p.nombre ASC, p.id ASC',
    nombre_desc: 'p.nombre DESC, p.id DESC'
  };
  const sort = typeof req.query.orden === 'string' ? req.query.orden : '';
  if (sort && !Object.prototype.hasOwnProperty.call(sortOptions, sort)) {
    return res.status(400).json({
      error: 'orden debe ser precio_asc, precio_desc, nombre_asc o nombre_desc.'
    });
  }

  const conditions = ['p.activo = 1'];
  const parameters = [];
  if (category) {
    conditions.push('(c.slug = ? OR c.nombre = ?)');
    parameters.push(category, category);
  }
  if (search) {
    conditions.push('(p.nombre LIKE ? OR p.descripcion LIKE ?)');
    parameters.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset)) {
    return res.status(400).json({ error: 'El número de página es demasiado grande.' });
  }

  const [products] = await pool.execute(
    `SELECT p.id, p.nombre, p.slug, p.descripcion, p.precio, p.imagen_url,
            c.nombre AS categoria, c.slug AS categoria_slug
     FROM productos p
     INNER JOIN categorias c ON c.id = p.categoria_id
     WHERE ${whereClause}
     ORDER BY ${sortOptions[sort] || 'p.id DESC'}
     LIMIT ? OFFSET ?`,
    [...parameters, limit, offset]
  );
  const [[countResult]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM productos p
     INNER JOIN categorias c ON c.id = p.categoria_id
     WHERE ${whereClause}`,
    parameters
  );
  const total = Number(countResult.total);

  return res.json({
    productos: products,
    paginacion: {
      page,
      limit,
      total,
      paginas: Math.ceil(total / limit)
    }
  });
}));

app.get('/api/productos/:id', asyncHandler(async (req, res) => {
  const productId = positiveInteger(req.params.id);
  if (!productId) {
    return res.status(400).json({ error: 'El id del producto debe ser un entero positivo.' });
  }

  const [products] = await pool.execute(
    `SELECT p.id, p.nombre, p.slug, p.descripcion, p.precio, p.imagen_url,
            c.nombre AS categoria, c.slug AS categoria_slug
     FROM productos p
     INNER JOIN categorias c ON c.id = p.categoria_id
     WHERE p.id = ? AND p.activo = 1
     LIMIT 1`,
    [productId]
  );

  if (products.length === 0) {
    return res.status(404).json({ error: 'Producto no encontrado.' });
  }

  const [variants] = await pool.execute(
    `SELECT id, talla, color, stock
     FROM variantes_producto
     WHERE producto_id = ?
     ORDER BY talla, color`,
    [productId]
  );

  return res.json({ ...products[0], variantes: variants });
}));

app.post('/api/checkout', asyncHandler(async (req, res) => {
  let stripe;
  try {
    stripe = getStripeClient();
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message });
  }

  if (!Array.isArray(req.body) || req.body.length === 0 || req.body.length > 50) {
    return res.status(400).json({ error: 'Envía un arreglo de 1 a 50 artículos con varianteId y cantidad.' });
  }

  const requestedItems = new Map();
  for (const item of req.body) {
    const variantId = positiveInteger(item && item.varianteId);
    const quantity = positiveInteger(item && item.cantidad);
    if (!variantId || !quantity || quantity > 99) {
      return res.status(400).json({ error: 'Cada artículo debe tener varianteId válido y cantidad entre 1 y 99.' });
    }

    const combinedQuantity = (requestedItems.get(variantId) || 0) + quantity;
    if (combinedQuantity > 99) {
      return res.status(400).json({ error: 'La cantidad máxima por variante es 99.' });
    }
    requestedItems.set(variantId, combinedQuantity);
  }

  const variantIds = [...requestedItems.keys()];
  const placeholders = variantIds.map(() => '?').join(', ');
  const connection = await pool.getConnection();
  let orderId;
  let orderTotalCents;
  let products;

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT vp.id AS variante_id, vp.talla, vp.color, vp.stock,
              p.nombre, p.precio, p.imagen_url,
              COALESCE((
                SELECT SUM(dp.cantidad)
                FROM detalle_pedido dp
                INNER JOIN pedidos pe ON pe.id = dp.pedido_id
                WHERE dp.variante_id = vp.id AND pe.estado = 'pendiente'
              ), 0) AS reservado
       FROM variantes_producto vp
       INNER JOIN productos p ON p.id = vp.producto_id
       WHERE vp.id IN (${placeholders}) AND p.activo = 1
       FOR UPDATE`,
      variantIds
    );

    if (rows.length !== variantIds.length) {
      await connection.rollback();
      return res.status(400).json({ error: 'Una o más variantes no existen o no están disponibles.' });
    }

    products = rows.map((row) => ({
      ...row,
      cantidad: requestedItems.get(row.variante_id),
      precio_centavos: priceToCents(row.precio)
    }));
    const unavailable = products.find(
      (product) => product.stock - Number(product.reservado) < product.cantidad
    );
    if (unavailable) {
      await connection.rollback();
      return res.status(409).json({
        error: `Stock insuficiente para ${unavailable.nombre}, talla ${unavailable.talla}.`
      });
    }

    orderTotalCents = products.reduce(
      (total, product) => total + product.precio_centavos * product.cantidad,
      0
    );
    if (!Number.isSafeInteger(orderTotalCents) || orderTotalCents <= 0) {
      await connection.rollback();
      return res.status(400).json({ error: 'El total del pedido no es válido.' });
    }

    const [orderResult] = await connection.execute(
      "INSERT INTO pedidos (total, estado) VALUES (?, 'pendiente')",
      [centsToDecimal(orderTotalCents)]
    );
    orderId = orderResult.insertId;

    for (const product of products) {
      await connection.execute(
        `INSERT INTO detalle_pedido
           (pedido_id, variante_id, nombre_producto, talla, color, cantidad, precio_unitario)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          product.variante_id,
          product.nombre,
          product.talla,
          product.color,
          product.cantidad,
          centsToDecimal(product.precio_centavos)
        ]
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      client_reference_id: String(orderId),
      metadata: { pedidoId: String(orderId) },
      expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      success_url: `${frontendUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontendUrl}/cancel.html`,
      line_items: products.map((product) => ({
        quantity: product.cantidad,
        price_data: {
          currency,
          unit_amount: product.precio_centavos,
          product_data: {
            name: `${product.nombre} - ${product.talla} / ${product.color}`,
            images: [product.imagen_url]
          }
        }
      }))
    });

    const [updateResult] = await pool.execute(
      'UPDATE pedidos SET stripe_session_id = ? WHERE id = ? AND estado = ?',
      [session.id, orderId, 'pendiente']
    );
    if (updateResult.affectedRows !== 1) {
      throw new Error(`No se pudo guardar la sesión de Stripe para el pedido ${orderId}.`);
    }
  } catch (error) {
    console.error('No se pudo crear o guardar la sesión de Stripe:', error.message);
    if (session) {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (expireError) {
        console.error('No se pudo expirar la sesión de Stripe:', expireError.message);
      }
    }
    try {
      await pool.execute(
        "UPDATE pedidos SET estado = 'cancelado' WHERE id = ? AND estado = 'pendiente'",
        [orderId]
      );
    } catch (cancelError) {
      console.error('No se pudo cancelar el pedido pendiente:', cancelError.message);
    }
    return res.status(502).json({ error: 'No se pudo iniciar el pago con Stripe.' });
  }

  return res.status(201).json({ url: session.url, pedidoId: orderId });
}));

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});

app.use((error, req, res, next) => {
  console.error('Error en la API:', error);
  if (res.headersSent) return next(error);
  return res.status(500).json({ error: 'Error interno del servidor.' });
});

async function startServer() {
  try {
    await pool.query('SELECT 1');
    app.listen(port, () => {
      console.log(`API disponible en http://localhost:${port}`);
    });
  } catch (error) {
    console.error('No se pudo conectar a MySQL. Revisa XAMPP y las variables DB_*:', error.message);
    await pool.end();
    process.exitCode = 1;
  }
}

startServer();
