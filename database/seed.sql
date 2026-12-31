USE tienda_boutique;

INSERT INTO categorias (nombre, slug) VALUES
  ('Tops', 'tops'),
  ('Bottoms', 'bottoms'),
  ('Sets', 'sets')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre);

INSERT INTO productos (categoria_id, nombre, slug, descripcion, precio, imagen_url) VALUES
  ((SELECT id FROM categorias WHERE slug = 'tops'), 'Blusa Brisa', 'blusa-brisa',
   'Blusa ligera de corte relajado, ideal para combinar todos los días.', 34.00,
   'https://images.unsplash.com/photo-1566206091558-7f218b696731?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'tops'), 'Top Aurora', 'top-aurora',
   'Top de tirantes con textura suave y silueta minimalista.', 28.00,
   'https://images.unsplash.com/photo-1551163943-3f6a855d1153?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'tops'), 'Camisa Nube', 'camisa-nube',
   'Camisa holgada de manga larga para llevar abierta o abotonada.', 42.00,
   'https://images.unsplash.com/photo-1598554747436-c9293d6a588f?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'bottoms'), 'Pantalón Duna', 'pantalon-duna',
   'Pantalón de tiro alto con pierna amplia y cintura cómoda.', 58.00,
   'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'bottoms'), 'Falda Marea', 'falda-marea',
   'Falda midi fluida con movimiento ligero y acabado mate.', 46.00,
   'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'bottoms'), 'Short Lino', 'short-lino',
   'Short de inspiración sastre con pliegues delanteros.', 39.00,
   'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'sets'), 'Set Solana', 'set-solana',
   'Conjunto coordinado de top y pantalón en tejido suave.', 76.00,
   'https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=900&q=85'),
  ((SELECT id FROM categorias WHERE slug = 'sets'), 'Set Oliva', 'set-oliva',
   'Conjunto de dos piezas con silueta relajada y tono natural.', 82.00,
   'https://images.unsplash.com/photo-1596783074918-c84cb06531ca?auto=format&fit=crop&w=900&q=85')
ON DUPLICATE KEY UPDATE
  categoria_id = VALUES(categoria_id),
  nombre = VALUES(nombre),
  descripcion = VALUES(descripcion),
  precio = VALUES(precio),
  imagen_url = VALUES(imagen_url);

INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Marfil', 8 FROM productos WHERE slug = 'blusa-brisa'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Marfil', 6 FROM productos WHERE slug = 'blusa-brisa'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Terracota', 5 FROM productos WHERE slug = 'top-aurora'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Terracota', 7 FROM productos WHERE slug = 'top-aurora'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Blanco', 4 FROM productos WHERE slug = 'camisa-nube'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'L', 'Blanco', 3 FROM productos WHERE slug = 'camisa-nube'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);

INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Arena', 5 FROM productos WHERE slug = 'pantalon-duna'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Arena', 6 FROM productos WHERE slug = 'pantalon-duna'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Negro', 4 FROM productos WHERE slug = 'falda-marea'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Negro', 5 FROM productos WHERE slug = 'falda-marea'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Oliva', 6 FROM productos WHERE slug = 'short-lino'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Oliva', 6 FROM productos WHERE slug = 'short-lino'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);

INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Terracota', 3 FROM productos WHERE slug = 'set-solana'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Terracota', 4 FROM productos WHERE slug = 'set-solana'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'S', 'Verde salvia', 3 FROM productos WHERE slug = 'set-oliva'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
INSERT INTO variantes_producto (producto_id, talla, color, stock)
SELECT id, 'M', 'Verde salvia', 4 FROM productos WHERE slug = 'set-oliva'
ON DUPLICATE KEY UPDATE stock = VALUES(stock);
