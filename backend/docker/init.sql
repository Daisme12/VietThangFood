-- ============================================================================
-- VIETTHANGFOOD ERP - MYSQL 8.0 INITIALIZATION
-- Đồng bộ 100% với Prisma Schema & Nghiệp vụ Frontend mới nhất
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `vietthangfood`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `vietthangfood`;

-- 1. BẢNG USERS
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `role` ENUM('admin', 'manager', 'staff', 'kitchen') NOT NULL DEFAULT 'staff',
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `users_username_key` (`username`),
  INDEX `idx_users_role_hidden` (`role`, `is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. BẢNG SUPPLIERS
CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `contact_name` VARCHAR(100) NULL,
  `phone` VARCHAR(30) NULL,
  `email` VARCHAR(100) NULL,
  `tax_code` VARCHAR(30) NULL,
  `address` VARCHAR(255) NULL,
  `note` VARCHAR(255) NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `suppliers_code_key` (`code`),
  INDEX `idx_suppliers_hidden` (`is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. BẢNG MATERIALS
CREATE TABLE IF NOT EXISTS `materials` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `supplier_id` INT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `unit` VARCHAR(30) NOT NULL,
  `unit_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `min_stock` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `note` VARCHAR(255) NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `materials_code_key` (`code`),
  INDEX `idx_materials_supplier_id` (`supplier_id`),
  INDEX `idx_materials_hidden` (`is_hidden`),
  CONSTRAINT `materials_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. BẢNG PURCHASE_ITEMS
CREATE TABLE IF NOT EXISTS `purchase_items` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `receipt_code` VARCHAR(30) NOT NULL,
  `receipt_date` DATE NOT NULL,
  `supplier_id` INT NOT NULL,
  `material_id` INT NOT NULL,
  `qty` DECIMAL(15, 3) NOT NULL,
  `unit_price` DECIMAL(15, 2) NOT NULL,
  `vat_rate` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  `vat_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `line_total` DECIMAL(15, 2) NOT NULL,
  `note` VARCHAR(255) NULL,
  `created_by` INT NOT NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  INDEX `idx_purchase_items_receipt_date` (`receipt_date`),
  INDEX `idx_purchase_items_receipt_code` (`receipt_code`),
  INDEX `idx_purchase_items_supplier_id` (`supplier_id`),
  INDEX `idx_purchase_items_material_id` (`material_id`),
  INDEX `idx_purchase_items_created_by` (`created_by`),
  CONSTRAINT `purchase_items_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `purchase_items_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `purchase_items_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. BẢNG CATEGORIES
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NULL,
  `name` VARCHAR(100) NOT NULL,
  `note` VARCHAR(255) NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  INDEX `idx_categories_sort_hidden` (`sort_order`, `is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. BẢNG PRODUCTS
CREATE TABLE IF NOT EXISTS `products` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `category_id` INT NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `package_spec` VARCHAR(50) NULL,
  `unit` VARCHAR(30) NOT NULL,
  `cost_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `price` DECIMAL(15, 2) NOT NULL,
  `vat_rate` DECIMAL(5, 2) NOT NULL DEFAULT 8.00,
  `batch_size` INT NOT NULL DEFAULT 50,
  `safety_stock` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `note` VARCHAR(255) NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `products_code_key` (`code`),
  INDEX `idx_products_category_id` (`category_id`),
  INDEX `idx_products_hidden` (`is_hidden`),
  CONSTRAINT `products_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. BẢNG RECIPE_ITEMS (CÔNG THỨC 1 MẺ)
CREATE TABLE IF NOT EXISTS `recipe_items` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `product_id` INT NOT NULL,
  `material_id` INT NOT NULL,
  `qty` DECIMAL(15, 4) NOT NULL DEFAULT 0.0000,
  `qty_per_batch` DECIMAL(15, 4) NOT NULL DEFAULT 0.0000,
  `unit_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uq_recipe_items_product_material` (`product_id`, `material_id`),
  INDEX `idx_recipe_items_product_id` (`product_id`),
  INDEX `idx_recipe_items_material_id` (`material_id`),
  CONSTRAINT `recipe_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `recipe_items_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. BẢNG REGIONS (KHU VỰC GIAO HÀNG)
CREATE TABLE IF NOT EXISTS `regions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `description` VARCHAR(255) NULL,
  `note` VARCHAR(255) NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `regions_code_key` (`code`),
  INDEX `idx_regions_hidden` (`is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8B. BẢNG PRODUCT_REGION_PRICES (BẢNG GIÁ SẢN PHẨM THEO KHU VỰC)
CREATE TABLE IF NOT EXISTS `product_region_prices` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `product_id` INT NOT NULL,
  `region_id` INT NOT NULL,
  `unit_price` DECIMAL(15, 2) NOT NULL,
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uq_product_region_prices_product_region` (`product_id`, `region_id`),
  INDEX `idx_product_region_prices_region_id` (`region_id`),
  CONSTRAINT `product_region_prices_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `product_region_prices_region_id_fkey` FOREIGN KEY (`region_id`) REFERENCES `regions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. BẢNG SHIPPERS (ĐƠN VỊ SHIP / GIAO VẬN)
CREATE TABLE IF NOT EXISTS `shippers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `vehicle_type` VARCHAR(150) NULL,
  `note` VARCHAR(255) NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `shippers_code_key` (`code`),
  INDEX `idx_shippers_hidden` (`is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. BẢNG CUSTOMERS
CREATE TABLE IF NOT EXISTS `customers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `representative` VARCHAR(100) NULL,
  `tax_code` VARCHAR(30) NULL,
  `phone` VARCHAR(30) NULL,
  `address` VARCHAR(255) NULL,
  `note` TEXT NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `customers_code_key` (`code`),
  INDEX `idx_customers_hidden` (`is_hidden`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. BẢNG CUSTOMER_LOCATIONS
CREATE TABLE IF NOT EXISTS `customer_locations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `customer_id` INT NOT NULL,
  `region_id` INT NULL,
  `shipper_id` INT NULL,
  `code` VARCHAR(30) NULL,
  `name` VARCHAR(150) NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `receiver_name` VARCHAR(100) NULL,
  `receiver_phone` VARCHAR(30) NULL,
  `sales_person` VARCHAR(100) NULL,
  `print_copies` INT NOT NULL DEFAULT 2,
  `apply_vat` BOOLEAN NOT NULL DEFAULT TRUE,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (`id`),
  INDEX `idx_customer_locations_customer_hidden` (`customer_id`, `is_hidden`),
  INDEX `idx_customer_locations_region_id` (`region_id`),
  INDEX `idx_customer_locations_shipper_id` (`shipper_id`),
  CONSTRAINT `customer_locations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `customer_locations_region_id_fkey` FOREIGN KEY (`region_id`) REFERENCES `regions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `customer_locations_shipper_id_fkey` FOREIGN KEY (`shipper_id`) REFERENCES `shippers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. BẢNG ORDERS (PGH & PXK)
CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `kind` VARCHAR(10) NOT NULL DEFAULT 'pgh',
  `order_type` ENUM('standard', 'compensation') NOT NULL DEFAULT 'standard',
  `parent_order_id` BIGINT NULL,
  `customer_id` INT NOT NULL,
  `location_id` INT NOT NULL,
  `shipper_id` INT NULL,
  `shipper_name` VARCHAR(100) NULL,
  `order_date` DATE NOT NULL,
  `delivery_at` DATETIME(0) NOT NULL,
  `status` ENUM('draft', 'pending', 'approved', 'blocked', 'in_production', 'ready', 'delivered', 'cancelled') NOT NULL DEFAULT 'draft',
  `check_level` ENUM('green', 'yellow', 'red') NULL,
  `is_paid` BOOLEAN NOT NULL DEFAULT FALSE,
  `paid_at` DATETIME(0) NULL,
  `note` TEXT NULL,
  `cancel_reason` VARCHAR(500) NULL,
  `cancelled_at` DATETIME(0) NULL,
  `delivery_code` VARCHAR(30) NULL,
  `delivered_at` DATETIME(0) NULL,
  `total_before_vat` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `total_vat` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `created_by` INT NOT NULL,
  `is_hidden` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `orders_code_key` (`code`),
  INDEX `idx_orders_order_date` (`order_date`),
  INDEX `idx_orders_delivery_at` (`delivery_at`),
  INDEX `idx_orders_status` (`status`),
  INDEX `idx_orders_customer_id` (`customer_id`),
  INDEX `idx_orders_location_id` (`location_id`),
  INDEX `idx_orders_shipper_id` (`shipper_id`),
  INDEX `idx_orders_parent_order_id` (`parent_order_id`),
  INDEX `idx_orders_status_check_delivery` (`status`, `check_level`, `delivery_at`),
  CONSTRAINT `orders_parent_order_id_fkey` FOREIGN KEY (`parent_order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `orders_location_id_fkey` FOREIGN KEY (`location_id`) REFERENCES `customer_locations` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `orders_shipper_id_fkey` FOREIGN KEY (`shipper_id`) REFERENCES `shippers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `orders_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. BẢNG ORDER_ITEMS
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT NOT NULL,
  `product_id` INT NOT NULL,
  `qty_ordered` DECIMAL(15, 3) NOT NULL,
  `qty_returned` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `unit_price` DECIMAL(15, 2) NOT NULL,
  `vat_rate` DECIMAL(5, 2) NOT NULL,
  `qty_from_stock` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `qty_to_produce` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `qty_delivered` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `qty_short` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `short_action` ENUM('compensate', 'close') NULL,
  `short_close_reason` VARCHAR(500) NULL,
  `make_up_order_id` BIGINT NULL,
  `note` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_order_items_order_id` (`order_id`),
  INDEX `idx_order_items_product_id` (`product_id`),
  INDEX `idx_order_items_make_up_order_id` (`make_up_order_id`),
  CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `order_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `order_items_make_up_order_id_fkey` FOREIGN KEY (`make_up_order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. BẢNG DAILY_KITCHEN_PLANS (KẾ HOẠCH BẾP & MẺ NẤU)
CREATE TABLE IF NOT EXISTS `daily_kitchen_plans` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `plan_date` DATE NOT NULL,
  `product_id` INT NOT NULL,
  `morning_stock` DECIMAL(15, 3) NOT NULL DEFAULT 0.000,
  `safety_buffer_percent` DECIMAL(5, 2) NOT NULL DEFAULT 10.00,
  `batch_count` DECIMAL(10, 2) NULL,
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uq_daily_kitchen_plan_date_product` (`plan_date`, `product_id`),
  INDEX `idx_daily_kitchen_plan_date` (`plan_date`),
  CONSTRAINT `daily_kitchen_plans_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. BẢNG STOCK_MOVEMENTS
CREATE TABLE IF NOT EXISTS `stock_movements` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `movement_date` DATE NOT NULL,
  `movement_type` ENUM('import', 'production_in', 'production_out', 'export_delivery', 'waste_loss', 'adjustment') NOT NULL,
  `product_id` INT NULL,
  `material_id` INT NULL,
  `qty` DECIMAL(15, 3) NOT NULL,
  `ref_table` VARCHAR(50) NULL,
  `ref_id` BIGINT NULL,
  `note` VARCHAR(255) NULL,
  `created_by` INT NOT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  INDEX `idx_stock_movements_date` (`movement_date`),
  INDEX `idx_stock_movements_type` (`movement_type`),
  INDEX `idx_stock_movements_product_type` (`product_id`, `movement_type`),
  INDEX `idx_stock_movements_material_type` (`material_id`, `movement_type`),
  INDEX `idx_stock_movements_ref` (`ref_table`, `ref_id`),
  CONSTRAINT `stock_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `stock_movements_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `stock_movements_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. BẢNG SETTINGS
CREATE TABLE IF NOT EXISTS `settings` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `setting_key` VARCHAR(100) NOT NULL,
  `setting_value` VARCHAR(255) NOT NULL,
  `description` VARCHAR(255) NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `settings_setting_key_key` (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- DỮ LIỆU MẪU TRÀ SỮA ĐỒNG BỘ 100% VỚI FRONTEND (VIETTHANGFOOD ERP)
-- ============================================================================

-- 1. TÀI KHOẢN NGƯỜI DÙNG
INSERT IGNORE INTO `users` (`id`, `username`, `password_hash`, `full_name`, `phone`, `role`, `is_hidden`) VALUES
(1, 'admin', '$2b$10$vietthangfoodadminhashplaceholder', 'Nguyễn Văn Thắng', '0867099978', 'admin', FALSE),
(2, 'ly_sales', '$2b$10$vietthangfoodstaffhashplaceholder', 'Chị Ly (Kinh doanh)', '0867099978', 'manager', FALSE),
(3, 'dung_kho', '$2b$10$vietthangfoodstaffhashplaceholder', 'Dung (Điều phối kho)', '0974846310', 'staff', FALSE),
(4, 'bep_hung', '$2b$10$vietthangfoodkitchenhashplaceholder', 'Lê Văn Hùng (Bếp trưởng)', '0912345678', 'kitchen', FALSE);

-- 2. NHÀ CUNG CẤP
INSERT IGNORE INTO `suppliers` (`id`, `code`, `name`, `contact_name`, `phone`, `email`, `tax_code`, `address`, `note`, `is_hidden`) VALUES
(1, 'NCC-PHUCLONG', 'Công ty TNHH Trà Phúc Long', 'Anh Minh', '0901112233', 'kinhdoanh@phuclongtea.vn', '0301234567', 'KCN Tân Bình, TP.HCM', 'Chuyên lá trà nguyên liệu thượng hạng', FALSE),
(2, 'NCC-GIATHINH', 'Công ty CP Nguyên Liệu Gia Thịnh Phát', 'Chị Lan', '0902223344', 'sales@giathinhphat.vn', '0302345678', 'Quận 12, TP.HCM', 'Mứt trái cây, trân châu, syrup', FALSE),
(3, 'NCC-KTC', 'Công ty TNHH KTC Food Việt Nam', 'Anh Tuấn', '0903334455', 'order@ktcfood.vn', '0103456789', 'Long Biên, Hà Nội', 'Bột kem béo, đường kính, sữa đặc', FALSE),
(4, 'NCC-BAOBIVT', 'Xưởng Bao Bì & Chai Nhựa Việt Thắng', 'Anh Dũng', '0904445566', 'baobi@vietthang.vn', '0104567890', 'Gia Lâm, Hà Nội', 'Chai PET 250ml, 330ml, can nhựa 2L/5L, tem nhãn', FALSE),
(5, 'NCC-HOANGGIA', 'Nhà Phân Phối Sữa & Kem Béo Hoàng Gia', 'Chị Hương', '0905556677', 'hoanggia@dairy.vn', '0105678901', 'Hoàng Mai, Hà Nội', 'Whipping Cream Anchor, sữa tươi thanh trùng', FALSE);

-- 3. NGUYÊN VẬT LIỆU (ĐƠN GIÁ CHUẨN TÍNH GIÁ COST MẺ NẤU)
INSERT IGNORE INTO `materials` (`id`, `supplier_id`, `code`, `name`, `unit`, `unit_price`, `min_stock`, `note`, `is_hidden`) VALUES
(1, 1, 'NL-TRA-LAI', 'Lục trà Xanh Hương Lài', 'kg', 220000.00, 10.000, 'Dùng cho trà trái cây và trà sữa lài', FALSE),
(2, 1, 'NL-TRA-ASSAM', 'Hồng trà Assam thượng hạng', 'kg', 240000.00, 15.000, 'Cốt hồng trà đậm vị', FALSE),
(3, 1, 'NL-TRA-OOLONG', 'Trà Ô Long rang đậm', 'kg', 280000.00, 10.000, 'Ủ trà sữa nướng & ô long', FALSE),
(4, 1, 'NL-TRA-THAIX', 'Trà Xanh Thái Lan', 'kg', 180000.00, 10.000, 'Dùng cho trà sữa Thái xanh', FALSE),
(5, 3, 'NL-BOT-BEOVT', 'Bột kem béo thực vật Indo', 'kg', 95000.00, 25.000, 'Pha chế nền trà sữa béo ngậy', FALSE),
(6, 3, 'NL-DUONG-CAT', 'Đường kính trắng tinh luyện', 'kg', 24000.00, 50.000, 'Nấu nước đường & pha chế', FALSE),
(7, 2, 'NL-DUONG-DEN', 'Đường đen Hàn Quốc', 'kg', 52000.00, 20.000, 'Nấu sốt đường đen', FALSE),
(8, 2, 'NL-MUT-DAO', 'Mứt Đào & Đào miếng ngâm', 'kg', 85000.00, 15.000, 'Trà đào Hàn Châu', FALSE),
(9, 2, 'NL-MUT-VAI', 'Mứt Vải & Vải ngâm', 'kg', 82000.00, 15.000, 'Trà vải Hàn Châu', FALSE),
(10, 2, 'NL-MUT-DAU', 'Mứt Dâu Tây Đà Lạt', 'kg', 98000.00, 10.000, 'Topping Panna Cotta Dâu Tây', FALSE),
(11, 2, 'NL-MUT-XOAI', 'Mứt Xoài Nhiệt Đới', 'kg', 90000.00, 10.000, 'Topping Panna Cotta Xoài', FALSE),
(12, 2, 'NL-MATCHA', 'Bột Matcha Uji Nhật Bản', 'kg', 650000.00, 5.000, 'Trà sữa Matcha 250ml & 330ml', FALSE),
(13, 1, 'NL-CAFE-HAT', 'Cà phê hạt rang mộc đặc biệt', 'kg', 185000.00, 10.000, 'Cà phê muối, bạc xỉu, machiato', FALSE),
(14, 3, 'NL-SUA-DAC', 'Sữa đặc có đường cao cấp', 'lon', 24000.00, 48.000, 'Pha cà phê & trà sữa truyền thống', FALSE),
(15, 5, 'NL-WHIPPING', 'Kem tươi Whipping Cream Anchor', 'lít', 135000.00, 12.000, 'Làm kem muối, kem cheese & panna cotta', FALSE),
(16, 5, 'NL-SUA-TUOI', 'Sữa tươi thanh trùng không đường', 'lít', 36000.00, 20.000, 'Pha bạc xỉu & panna cotta', FALSE),
(17, 2, 'NL-GELATIN', 'Bột Gelatin & Kem sữa Panna Cotta', 'kg', 320000.00, 5.000, 'Làm đông Panna Cotta', FALSE),
(18, 5, 'NL-MUOI-BIEN', 'Muối biển hồng & Kem Cheese', 'hộp', 115000.00, 10.000, 'Lớp kem mặn cà phê muối', FALSE),
(19, 4, 'NL-CHAI-250', 'Bộ Chai PET 250ml + Nắp + Tem', 'bộ', 1500.00, 500.000, 'Đóng chai dòng 250ml', FALSE),
(20, 4, 'NL-CHAI-330', 'Bộ Chai PET 330ml + Nắp + Tem', 'bộ', 1800.00, 500.000, 'Đóng chai dòng 330ml / 350ml', FALSE),
(21, 4, 'NL-HU-PANNA', 'Hũ nhựa Panna Cotta + Nắp', 'hũ', 1400.00, 300.000, 'Đóng hũ Panna Cotta', FALSE),
(22, 4, 'NL-CAN-5L', 'Can nhựa 5L + Nắp niêm phong', 'can', 12000.00, 50.000, 'Đựng cốt trà & trà sữa can 5L', FALSE),
(23, 4, 'NL-CAN-2L', 'Can nhựa 2L + Nắp niêm phong', 'can', 7500.00, 50.000, 'Đựng sốt đường đen can 2L', FALSE);

-- 4. DANH MỤC SẢN PHẨM
INSERT IGNORE INTO `categories` (`id`, `code`, `name`, `note`, `sort_order`, `is_hidden`) VALUES
(1, 'DM-TT250', 'DÒNG GIÁ TỐT 250ML', 'Các dòng trà sữa chai 250ml cho canteen trường học', 1, FALSE),
(2, 'DM-TS330', 'TRÀ SỮA 330ML', 'Các dòng trà sữa chai 330ml chuẩn vị Hàn Châu', 2, FALSE),
(3, 'DM-TRAICAY', 'TRÀ TRÁI CÂY HÀN CHÂU', 'Trà đào, trà vải tươi mát 350ml', 3, FALSE),
(4, 'DM-CAFE', 'CÀ PHÊ HÀN CHÂU', 'Cà phê muối, bạc xỉu, machiato đóng chai', 4, FALSE),
(5, 'DM-PANNA', 'PANNA COTTA', 'Tráng miệng Panna Cotta hũ vị Dâu, Xoài', 5, FALSE),
(6, 'DM-COTPHA', 'CỐT TRÀ & SỐT PHA CHẾ', 'Cốt trà can 5L và sốt đường đen can 2L giao đại lý', 6, FALSE);

-- 5. SẢN PHẨM (18 MÓN TRÀ SỮA & ĐỒ UỐNG CHUẨN)
INSERT IGNORE INTO `products` (`id`, `category_id`, `code`, `name`, `package_spec`, `unit`, `cost_price`, `price`, `vat_rate`, `batch_size`, `safety_stock`, `note`, `is_hidden`) VALUES
(1, 3, 'TTC_DAO', 'Trà Đào Hàn Châu 350ml', 'Chai 350ml', 'Chai', 7126.00, 18000.00, 8.00, 50, 10.000, 'Trà đào miếng giòn ngọt', FALSE),
(2, 1, 'TS_TT_250', 'Trà Sữa Truyền Thống 250ml', 'Chai 250ml', 'Chai', 7040.00, 15000.00, 8.00, 50, 15.000, 'Hồng trà Assam truyền thống', FALSE),
(3, 2, 'TS_LAI_330', 'Trà Sữa Lài Hàn Châu 330ml', 'Chai 330ml', 'Chai', 8270.00, 20000.00, 8.00, 50, 10.000, 'Trà sữa hương lài thanh mát', FALSE),
(4, 5, 'PC_DAU', 'Panna Cotta Dâu Tây', 'Hũ 150g', 'Hũ', 6820.00, 16000.00, 8.00, 50, 10.000, 'Panna Cotta sốt dâu Đà Lạt', FALSE),
(5, 2, 'TS_MATCHA_330', 'Trà Sữa Matcha Hàn Châu 330ml', 'Chai 330ml', 'Chai', 9640.00, 22000.00, 8.00, 50, 10.000, 'Matcha Nhật Bản đậm vị', FALSE),
(6, 1, 'TS_NUONG_250', 'Trà Sữa Nướng 250ml', 'Chai 250ml', 'Chai', 7360.00, 16000.00, 8.00, 50, 10.000, 'Hương caramel nướng đặc trưng', FALSE),
(7, 3, 'TTC_VAI', 'Trà Vải Hàn Châu 350ml', 'Chai 350ml', 'Chai', 7040.00, 18000.00, 8.00, 50, 10.000, 'Trà lài vải thiều', FALSE),
(8, 4, 'CF_MUOI', 'Cà Phê Muối Hàn Châu 250ml', 'Chai 250ml', 'Chai', 9480.00, 20000.00, 8.00, 50, 10.000, 'Cà phê phin kết hợp kem muối béo', FALSE),
(9, 4, 'CF_BACXIU', 'Bạc Xỉu Sữa Tươi Hàn Châu 250ml', 'Chai 250ml', 'Chai', 7820.00, 18000.00, 8.00, 50, 10.000, 'Bạc xỉu 3 tầng sữa tươi', FALSE),
(10, 4, 'TM_CFM', 'Cafe Machiato - Hàn Châu', 'Chai 330ml', 'Chai', 9900.00, 22000.00, 8.00, 50, 10.000, 'Cafe đậm vị lớp kem macchiato', FALSE),
(11, 1, 'TS_MATCHA_250', 'Trà Sữa Matcha 250ml', 'Chai 250ml', 'Chai', 8120.00, 17000.00, 8.00, 50, 10.000, 'Matcha dòng 250ml', FALSE),
(12, 5, 'PC_XOAI', 'Panna Cotta Xoài Nhiệt Đới', 'Hũ 150g', 'Hũ', 6660.00, 16000.00, 8.00, 50, 10.000, 'Panna Cotta sốt xoài', FALSE),
(13, 6, 'GP_HONGTRA_5L', 'Cốt Hồng Trà Đậm Vị (Can 5L)', 'Can 5 Lít', 'Can', 83400.00, 190000.00, 8.00, 10, 5.000, 'Cốt trà pha sẵn đóng can 5L', FALSE),
(14, 6, 'GP_TSNUONG_5L', 'Cốt Trà Sữa Nướng Đậm Đà (Can 5L)', 'Can 5 Lít', 'Can', 108500.00, 245000.00, 8.00, 10, 5.000, 'Cốt trà sữa nướng đóng can 5L', FALSE),
(15, 2, 'TS_NUONG_330', 'Trà Sữa Nướng Hàn Châu 330ml', 'Chai 330ml', 'Chai', 8620.00, 21000.00, 8.00, 50, 10.000, 'Trà sữa nướng 330ml', FALSE),
(16, 2, 'TS_HONG_330', 'Hồng Trà Sữa Hàn Châu 330ml', 'Chai 330ml', 'Chai', 8240.00, 20000.00, 8.00, 50, 10.000, 'Hồng trà sữa 330ml', FALSE),
(17, 6, 'GP_DUONGDEN_2L', 'Sốt Đường Đen Hàn Quốc (Can 2L)', 'Can 2 Lít', 'Can', 60900.00, 135000.00, 8.00, 10, 5.000, 'Sốt đường đen sệt nấu sẵn can 2L', FALSE),
(18, 2, 'TS_THAIX_330', 'Trà Sữa Thái Xanh Hàn Châu 330ml', 'Chai 330ml', 'Chai', 8040.00, 20000.00, 8.00, 50, 10.000, 'Trà sữa Thái xanh 330ml', FALSE);

-- 6. CÔNG THỨC 1 MẺ NẤU (RECIPE_ITEMS)
INSERT IGNORE INTO `recipe_items` (`product_id`, `material_id`, `qty`, `qty_per_batch`, `unit_price`) VALUES
-- 1. Trà Đào Hàn Châu 350ml (50 Chai/mẻ)
(1, 1, 0.0100, 0.5000, 220000.00),
(1, 8, 0.0300, 1.5000, 85000.00),
(1, 6, 0.0240, 1.2000, 24000.00),
(1, 20, 1.0000, 50.0000, 1800.00),
-- 2. Trà Sữa Truyền Thống 250ml (50 Chai/mẻ)
(2, 2, 0.0100, 0.5000, 240000.00),
(2, 5, 0.0280, 1.4000, 95000.00),
(2, 6, 0.0200, 1.0000, 24000.00),
(2, 19, 1.0000, 50.0000, 1500.00),
-- 3. Trà Sữa Lài Hàn Châu 330ml (50 Chai/mẻ)
(3, 1, 0.0120, 0.6000, 220000.00),
(3, 5, 0.0340, 1.7000, 95000.00),
(3, 6, 0.0250, 1.2500, 24000.00),
(3, 20, 1.0000, 50.0000, 1800.00),
-- 4. Panna Cotta Dâu Tây (50 Hũ/mẻ)
(4, 15, 0.0200, 1.0000, 135000.00),
(4, 16, 0.0400, 2.0000, 36000.00),
(4, 10, 0.0120, 0.6000, 98000.00),
(4, 17, 0.0030, 0.1500, 320000.00),
(4, 21, 1.0000, 50.0000, 1400.00),
-- 5. Trà Sữa Matcha Hàn Châu 330ml (50 Chai/mẻ)
(5, 12, 0.0060, 0.3000, 650000.00),
(5, 5, 0.0340, 1.7000, 95000.00),
(5, 6, 0.0240, 1.2000, 24000.00),
(5, 20, 1.0000, 50.0000, 1800.00),
-- 6. Trà Sữa Nướng 250ml (50 Chai/mẻ)
(6, 3, 0.0100, 0.5000, 280000.00),
(6, 5, 0.0280, 1.4000, 95000.00),
(6, 6, 0.0200, 1.0000, 24000.00),
(6, 19, 1.0000, 50.0000, 1500.00),
-- 7. Trà Vải Hàn Châu 350ml (50 Chai/mẻ)
(7, 1, 0.0100, 0.5000, 220000.00),
(7, 9, 0.0300, 1.5000, 82000.00),
(7, 6, 0.0240, 1.2000, 24000.00),
(7, 20, 1.0000, 50.0000, 1800.00),
-- 8. Cà Phê Muối Hàn Châu 250ml (50 Chai/mẻ = 474,000đ -> 9,480đ/Chai)
(8, 13, 0.0240, 1.2000, 185000.00),
(8, 14, 0.0800, 4.0000, 24000.00),
(8, 15, 0.0120, 0.6000, 135000.00),
(8, 19, 1.0000, 50.0000, 1500.00),
-- 9. Bạc Xỉu Sữa Tươi Hàn Châu 250ml (50 Chai/mẻ)
(9, 13, 0.0160, 0.8000, 185000.00),
(9, 14, 0.0800, 4.0000, 24000.00),
(9, 16, 0.0400, 2.0000, 36000.00),
(9, 19, 1.0000, 50.0000, 1500.00),
-- 10. Cafe Machiato - Hàn Châu (50 Chai/mẻ)
(10, 13, 0.0260, 1.3000, 185000.00),
(10, 15, 0.0160, 0.8000, 135000.00),
(10, 14, 0.0400, 2.0000, 24000.00),
(10, 20, 1.0000, 50.0000, 1800.00),
-- 11. Trà Sữa Matcha 250ml (50 Chai/mẻ)
(11, 12, 0.0050, 0.2500, 650000.00),
(11, 5, 0.0280, 1.4000, 95000.00),
(11, 6, 0.0200, 1.0000, 24000.00),
(11, 19, 1.0000, 50.0000, 1500.00),
-- 12. Panna Cotta Xoài Nhiệt Đới (50 Hũ/mẻ)
(12, 15, 0.0200, 1.0000, 135000.00),
(12, 16, 0.0400, 2.0000, 36000.00),
(12, 11, 0.0120, 0.6000, 90000.00),
(12, 17, 0.0030, 0.1500, 320000.00),
(12, 21, 1.0000, 50.0000, 1400.00),
-- 13. Cốt Hồng Trà Đậm Vị (Can 5L - 10 Can/mẻ)
(13, 2, 0.1800, 1.8000, 240000.00),
(13, 6, 0.2500, 2.5000, 24000.00),
(13, 22, 1.0000, 10.0000, 12000.00),
-- 14. Cốt Trà Sữa Nướng Đậm Đà (Can 5L - 10 Can/mẻ)
(14, 3, 0.1800, 1.8000, 280000.00),
(14, 5, 0.4000, 4.0000, 95000.00),
(14, 6, 0.2500, 2.5000, 24000.00),
(14, 22, 1.0000, 10.0000, 12000.00),
-- 15. Trà Sữa Nướng Hàn Châu 330ml (50 Chai/mẻ)
(15, 3, 0.0120, 0.6000, 280000.00),
(15, 5, 0.0300, 1.5000, 95000.00),
(15, 6, 0.0250, 1.2500, 24000.00),
(15, 20, 1.0000, 50.0000, 1800.00),
-- 16. Hồng Trà Sữa Hàn Châu 330ml (50 Chai/mẻ)
(16, 2, 0.0120, 0.6000, 240000.00),
(16, 5, 0.0300, 1.5000, 95000.00),
(16, 6, 0.0250, 1.2500, 24000.00),
(16, 20, 1.0000, 50.0000, 1800.00),
-- 17. Sốt Đường Đen Hàn Quốc (Can 2L - 10 Can/mẻ)
(17, 7, 0.8000, 8.0000, 52000.00),
(17, 6, 0.2500, 2.5000, 24000.00),
(17, 23, 1.0000, 10.0000, 7500.00),
-- 18. Trà Sữa Thái Xanh Hàn Châu 330ml (50 Chai/mẻ)
(18, 4, 0.0120, 0.6000, 180000.00),
(18, 5, 0.0360, 1.8000, 95000.00),
(18, 6, 0.0220, 1.1000, 24000.00),
(18, 20, 1.0000, 50.0000, 1800.00);

-- 7. KHU VỰC GIAO HÀNG
INSERT IGNORE INTO `regions` (`id`, `code`, `name`, `description`, `note`, `is_hidden`) VALUES
(1, 'KV-HN', 'Nội thành Hà Nội', 'Cầu Giấy, Ba Đình, Đống Đa, Hoàn Kiếm, Tây Hồ', 'Giao sáng 6h30 - 8h30', FALSE),
(2, 'KV-HD', 'Hà Đông - Nam Từ Liêm', 'Khu vực Keangnam, Mỹ Đình, Hà Đông', 'Giao theo tuyến xe tải sáng', FALSE),
(3, 'KV-LB', 'Long Biên - Gia Lâm', 'Xưởng sản xuất & vùng lân cận', 'Giao nhanh 30 phút', FALSE),
(4, 'KV-TN', 'Thái Nguyên - Các tỉnh', 'Gửi xe khách hoặc xe lạnh liên tỉnh', 'Đóng thùng xốp giữ nhiệt', FALSE);

-- 8. ĐƠN VỊ SHIP / TÀI XẾ
INSERT IGNORE INTO `shippers` (`id`, `code`, `name`, `phone`, `vehicle_type`, `note`, `is_hidden`) VALUES
(1, 'SHIP-LUONG', 'A Lương', '0912001001', 'Xe máy thùng giữ nhiệt', 'Phụ trách tuyến Cầu Giấy - Tây Hồ', FALSE),
(2, 'SHIP-HAI', 'A Hải', '0912002002', 'Xe tải nhẹ 500kg', 'Phụ trách tuyến trường học số lượng lớn', FALSE),
(3, 'SHIP-TUAN', 'A Tuấn', '0912003003', 'Xe máy giao nhanh', 'Chạy đơn bù & đơn phát sinh', FALSE);

-- 9. KHÁCH HÀNG & ĐỊA ĐIỂM GIAO HÀNG
INSERT IGNORE INTO `customers` (`id`, `code`, `name`, `tax_code`, `phone`, `address`, `note`, `is_hidden`) VALUES
(1, 'KH-HONGANH', 'Công Ty TNHH Phát Triển TM & DV Hồng Anh', '0108889991', '0988111222', '144 Xuân Thủy, Cầu Giấy, Hà Nội', 'Đối tác canteen hệ thống trường học', FALSE),
(2, 'KH-HANCHAU', 'Chuỗi Trà Sữa Hàn Châu Tea', '0107776662', '0977333444', '68 Nguyễn Chí Thanh, Đống Đa, Hà Nội', 'Lấy hàng chai 330ml & trà trái cây hàng ngày', FALSE),
(3, 'KH-VIETTHANG', 'Hệ Thống Canteen Doanh Nghiệp Việt Thắng', '01N8006168', '0966555666', 'Tòa nhà Keangnam & FPT Tower, Hà Nội', 'Lấy dòng 250ml, Panna Cotta & Cà phê muối', FALSE);

INSERT IGNORE INTO `customer_locations` (`id`, `customer_id`, `region_id`, `code`, `name`, `address`, `receiver_name`, `receiver_phone`, `print_copies`, `is_hidden`) VALUES
(1, 1, 1, 'LOC-DHQG', 'Canteen ĐH Quốc Gia', '144 Xuân Thủy, Cầu Giấy, Hà Nội', 'Cô Lan', '0981234561', 2, FALSE),
(2, 1, 1, 'LOC-CVA', 'Canteen THPT Chu Văn An', 'Số 10 Thụy Khuê, Tây Hồ, Hà Nội', 'Cô Hoa', '0981234562', 2, FALSE),
(3, 1, 1, 'LOC-BKHN', 'Canteen ĐH Bách Khoa', 'Số 1 Đại Cồ Việt, Hai Bà Trưng, Hà Nội', 'Anh Nam', '0981234563', 2, FALSE),
(4, 2, 1, 'LOC-HC-CG', 'Hàn Châu - Cơ sở Cầu Giấy', '85 Trần Thái Tông, Cầu Giấy, Hà Nội', 'Chị Linh', '0972345671', 2, FALSE),
(5, 2, 3, 'LOC-HC-LB', 'Hàn Châu - Cơ sở Long Biên', '120 Nguyễn Văn Cừ, Long Biên, Hà Nội', 'Anh Hùng', '0972345672', 2, FALSE),
(6, 3, 2, 'LOC-KEANG', 'Keangnam Landmark 72', 'Phạm Hùng, Nam Từ Liêm, Hà Nội', 'Chị Mai', '0963456781', 2, FALSE),
(7, 3, 1, 'LOC-FPT', 'FPT Tower Cầu Giấy', 'Số 10 Phạm Văn Bạch, Cầu Giấy, Hà Nội', 'Bạn Trâm', '0963456782', 2, FALSE);

-- 10. PHIẾU NHẬP KHO NGUYÊN VẬT LIỆU BAN ĐẦU (ĐỂ CÓ TỒN KHO NVL THỰC TẾ)
INSERT IGNORE INTO `purchase_items` (`id`, `receipt_code`, `receipt_date`, `supplier_id`, `material_id`, `qty`, `unit_price`, `vat_rate`, `vat_amount`, `line_total`, `note`, `created_by`, `is_hidden`) VALUES
(1, 'PNK-202611-001', DATE_SUB(CURDATE(), INTERVAL 2 DAY), 1, 1, 50.000, 220000.00, 0.00, 0.00, 11000000.00, 'Nhập kho đầu tháng', 1, FALSE),
(2, 'PNK-202611-001', DATE_SUB(CURDATE(), INTERVAL 2 DAY), 1, 2, 60.000, 240000.00, 0.00, 0.00, 14400000.00, 'Nhập kho đầu tháng', 1, FALSE),
(3, 'PNK-202611-001', DATE_SUB(CURDATE(), INTERVAL 2 DAY), 1, 3, 40.000, 280000.00, 0.00, 0.00, 11200000.00, 'Nhập kho đầu tháng', 1, FALSE),
(4, 'PNK-202611-002', DATE_SUB(CURDATE(), INTERVAL 2 DAY), 3, 5, 100.000, 95000.00, 0.00, 0.00, 9500000.00, 'Nhập bột kem béo', 1, FALSE),
(5, 'PNK-202611-002', DATE_SUB(CURDATE(), INTERVAL 2 DAY), 3, 6, 150.000, 24000.00, 0.00, 0.00, 3600000.00, 'Nhập đường kính trắng', 1, FALSE),
(6, 'PNK-202611-003', DATE_SUB(CURDATE(), INTERVAL 1 DAY), 4, 19, 2000.000, 1500.00, 0.00, 0.00, 3000000.00, 'Nhập chai PET 250ml', 1, FALSE),
(7, 'PNK-202611-003', DATE_SUB(CURDATE(), INTERVAL 1 DAY), 4, 20, 2000.000, 1800.00, 0.00, 0.00, 3600000.00, 'Nhập chai PET 330ml', 1, FALSE);

INSERT IGNORE INTO `stock_movements` (`id`, `movement_date`, `movement_type`, `product_id`, `material_id`, `qty`, `ref_table`, `ref_id`, `note`, `created_by`) VALUES
(1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'import', NULL, 1, 50.000, 'purchase_items', 1, 'Nhập kho Lục trà lài', 1),
(2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'import', NULL, 2, 60.000, 'purchase_items', 2, 'Nhập kho Hồng trà Assam', 1),
(3, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'import', NULL, 3, 40.000, 'purchase_items', 3, 'Nhập kho Trà Ô Long', 1),
(4, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'import', NULL, 5, 100.000, 'purchase_items', 4, 'Nhập kho Bột kem béo', 1),
(5, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'import', NULL, 6, 150.000, 'purchase_items', 5, 'Nhập kho Đường kính', 1),
(6, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'import', NULL, 19, 2000.000, 'purchase_items', 6, 'Nhập kho Chai PET 250ml', 1),
(7, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'import', NULL, 20, 2000.000, 'purchase_items', 7, 'Nhập kho Chai PET 330ml', 1);

-- 11. ĐƠN HÀNG MẪU (PGH & PXK CHO HÔM NAY & HÔM QUA)
INSERT IGNORE INTO `orders` (`id`, `code`, `kind`, `order_type`, `parent_order_id`, `customer_id`, `location_id`, `shipper_id`, `shipper_name`, `order_date`, `delivery_at`, `status`, `check_level`, `is_paid`, `note`, `total_before_vat`, `total_vat`, `total_amount`, `created_by`, `is_hidden`) VALUES
(1, 'PGH-001', 'pgh', 'standard', NULL, 1, 1, 1, 'A Lương', CURDATE(), CONCAT(CURDATE(), ' 07:30:00'), 'approved', 'yellow', FALSE, 'Giao sớm trước giờ ra chơi', 4410000.00, 352800.00, 4762800.00, 1, FALSE),
(2, 'PXK-001', 'pxk', 'standard', 1, 1, 1, 1, 'A Lương', CURDATE(), CONCAT(CURDATE(), ' 07:30:00'), 'delivered', 'green', FALSE, 'Phiếu xuất kho từ PGH-001', 4410000.00, 352800.00, 4762800.00, 1, FALSE),
(3, 'PGH-002', 'pgh', 'standard', NULL, 1, 2, 2, 'A Hải', CURDATE(), CONCAT(CURDATE(), ' 08:00:00'), 'approved', 'yellow', FALSE, 'Giao cổng phụ canteen', 5130000.00, 410400.00, 5540400.00, 1, FALSE),
(4, 'PXK-002', 'pxk', 'standard', 3, 1, 2, 2, 'A Hải', CURDATE(), CONCAT(CURDATE(), ' 08:00:00'), 'delivered', 'green', TRUE, 'Đã thanh toán chuyển khoản', 5130000.00, 410400.00, 5540400.00, 1, FALSE),
(5, 'PGH-003', 'pgh', 'standard', NULL, 2, 4, 1, 'A Lương', CURDATE(), CONCAT(CURDATE(), ' 08:30:00'), 'approved', 'yellow', FALSE, 'Đơn trà sữa 330ml + cốt pha chế', 10040000.00, 803200.00, 10843200.00, 1, FALSE),
(6, 'PGH-004', 'pgh', 'standard', NULL, 3, 6, 2, 'A Hải', DATE_SUB(CURDATE(), INTERVAL 1 DAY), CONCAT(DATE_SUB(CURDATE(), INTERVAL 1 DAY), ' 07:45:00'), 'delivered', 'green', TRUE, 'Đơn hôm qua đã giao đủ', 5400000.00, 432000.00, 5832000.00, 1, FALSE),
(7, 'PXK-004', 'pxk', 'standard', 6, 3, 6, 2, 'A Hải', DATE_SUB(CURDATE(), INTERVAL 1 DAY), CONCAT(DATE_SUB(CURDATE(), INTERVAL 1 DAY), ' 07:45:00'), 'delivered', 'green', TRUE, 'Đã thu tiền mặt', 5400000.00, 432000.00, 5832000.00, 1, FALSE);

INSERT IGNORE INTO `order_items` (`id`, `order_id`, `product_id`, `qty_ordered`, `qty_returned`, `unit_price`, `vat_rate`, `qty_from_stock`, `qty_to_produce`, `qty_delivered`, `qty_short`, `note`) VALUES
-- PGH-001 & PXK-001 (ĐH Quốc Gia)
(1, 1, 1, 70.000, 0.000, 18000.00, 8.00, 0.000, 70.000, 70.000, 0.000, NULL),
(2, 1, 2, 60.000, 0.000, 15000.00, 8.00, 0.000, 60.000, 60.000, 0.000, NULL),
(3, 1, 3, 60.000, 0.000, 20000.00, 8.00, 0.000, 60.000, 60.000, 0.000, NULL),
(4, 1, 8, 55.000, 0.000, 20000.00, 8.00, 0.000, 55.000, 55.000, 0.000, NULL),
(5, 2, 1, 70.000, 0.000, 18000.00, 8.00, 70.000, 0.000, 70.000, 0.000, NULL),
(6, 2, 2, 60.000, 0.000, 15000.00, 8.00, 60.000, 0.000, 60.000, 0.000, NULL),
(7, 2, 3, 60.000, 0.000, 20000.00, 8.00, 60.000, 0.000, 60.000, 0.000, NULL),
(8, 2, 8, 55.000, 0.000, 20000.00, 8.00, 55.000, 0.000, 55.000, 0.000, NULL),
-- PGH-002 & PXK-002 (THPT Chu Văn An)
(9, 3, 4, 45.000, 0.000, 16000.00, 8.00, 0.000, 45.000, 45.000, 0.000, NULL),
(10, 3, 5, 65.000, 0.000, 22000.00, 8.00, 0.000, 65.000, 65.000, 0.000, NULL),
(11, 3, 6, 60.000, 0.000, 16000.00, 8.00, 0.000, 60.000, 60.000, 0.000, NULL),
(12, 3, 7, 60.000, 0.000, 18000.00, 8.00, 0.000, 60.000, 60.000, 0.000, NULL),
(13, 3, 9, 50.000, 0.000, 18000.00, 8.00, 0.000, 50.000, 50.000, 0.000, NULL),
(14, 4, 4, 45.000, 0.000, 16000.00, 8.00, 45.000, 0.000, 45.000, 0.000, NULL),
(15, 4, 5, 65.000, 0.000, 22000.00, 8.00, 65.000, 0.000, 65.000, 0.000, NULL),
(16, 4, 6, 60.000, 0.000, 16000.00, 8.00, 60.000, 0.000, 60.000, 0.000, NULL),
(17, 4, 7, 60.000, 0.000, 18000.00, 8.00, 60.000, 0.000, 60.000, 0.000, NULL),
(18, 4, 9, 50.000, 0.000, 18000.00, 8.00, 50.000, 0.000, 50.000, 0.000, NULL),
-- PGH-003 (Hàn Châu Cầu Giấy)
(19, 5, 13, 25.000, 0.000, 190000.00, 8.00, 0.000, 25.000, 0.000, 0.000, NULL),
(20, 5, 14, 10.000, 0.000, 245000.00, 8.00, 0.000, 10.000, 0.000, 0.000, NULL),
(21, 5, 17, 16.000, 0.000, 135000.00, 8.00, 0.000, 16.000, 0.000, 0.000, NULL),
(22, 5, 16, 20.000, 0.000, 20000.00, 8.00, 0.000, 20.000, 0.000, 0.000, NULL),
(23, 5, 18, 14.000, 0.000, 20000.00, 8.00, 0.000, 14.000, 0.000, 0.000, NULL),
-- PGH-004 & PXK-004 (Keangnam hôm qua)
(24, 6, 10, 45.000, 0.000, 22000.00, 8.00, 45.000, 0.000, 45.000, 0.000, NULL),
(25, 6, 11, 50.000, 0.000, 17000.00, 8.00, 50.000, 0.000, 50.000, 0.000, NULL),
(26, 6, 12, 45.000, 0.000, 16000.00, 8.00, 45.000, 0.000, 45.000, 0.000, NULL),
(27, 6, 14, 10.000, 0.000, 245000.00, 8.00, 10.000, 0.000, 10.000, 0.000, NULL),
(28, 7, 10, 45.000, 0.000, 22000.00, 8.00, 45.000, 0.000, 45.000, 0.000, NULL),
(29, 7, 11, 50.000, 0.000, 17000.00, 8.00, 50.000, 0.000, 50.000, 0.000, NULL),
(30, 7, 12, 45.000, 0.000, 16000.00, 8.00, 45.000, 0.000, 45.000, 0.000, NULL),
(31, 7, 14, 10.000, 0.000, 245000.00, 8.00, 10.000, 0.000, 10.000, 0.000, NULL);

-- 12. CÀI ĐẶT HỆ THỐNG MẶC ĐỊNH
INSERT IGNORE INTO `settings` (`id`, `setting_key`, `setting_value`, `description`) VALUES
(1, 'company_name', 'CÔNG TY TNHH VIET THANG FOOD', 'Tên công ty in trên phiếu giao hàng'),
(2, 'company_address', 'Long Biên, Hà Nội', 'Địa chỉ công ty'),
(3, 'company_tax_code', '01N8006168', 'Mã số thuế'),
(4, 'company_phone', '0867099978', 'Hotline liên hệ'),
(5, 'kitchen_safety_buffer_percent', '10', 'Phần trăm định mức bù an toàn mặc định của Bếp (%)');

SET FOREIGN_KEY_CHECKS = 1;
