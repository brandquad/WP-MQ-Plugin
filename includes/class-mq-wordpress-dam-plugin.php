<?php

if (! defined('ABSPATH')) {
	exit;
}

final class MQ_WordPress_DAM_Plugin {
	private static $instance = null;

	public static function instance() {
		if (null === self::$instance) {
			self::$instance = new self();
		}

		return self::$instance;
	}

	private function __construct() {
		$store      = new MQ_WordPress_DAM_Session_Store();
		$client     = new MQ_WordPress_DAM_Client($store);
		$importer   = new MQ_WordPress_DAM_Importer($client);
		$rest       = new MQ_WordPress_DAM_REST_Controller($store, $client, $importer);
		$admin      = new MQ_WordPress_DAM_Admin();

		add_action('rest_api_init', array($rest, 'register_routes'));
		add_action('init', array($admin, 'register'));
	}
}
