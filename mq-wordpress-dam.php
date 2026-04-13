<?php
/**
 * Plugin Name: Mediaquad DAM
 * Description: Import Mediaquad DAM assets into WordPress Media Library from the editor and admin media screens.
 * Version: 0.1.0
 * Requires at least: 6.4
 * Requires PHP: 7.4
 * Author: Mediaquad
 * License: GPL v2 or later
 * Text Domain: mq-wordpress-dam
 */

if (! defined('ABSPATH')) {
	exit;
}

define('MQ_WORDPRESS_DAM_VERSION', '0.1.0');
define('MQ_WORDPRESS_DAM_FILE', __FILE__);
define('MQ_WORDPRESS_DAM_DIR', plugin_dir_path(__FILE__));
define('MQ_WORDPRESS_DAM_URL', plugin_dir_url(__FILE__));

require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-session-store.php';
require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-client.php';
require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-importer.php';
require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-rest-controller.php';
require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-admin.php';
require_once MQ_WORDPRESS_DAM_DIR . 'includes/class-mq-wordpress-dam-plugin.php';

MQ_WordPress_DAM_Plugin::instance();
