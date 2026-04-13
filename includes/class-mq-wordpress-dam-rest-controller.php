<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_REST_Controller {
	private MQ_WordPress_DAM_Session_Store $store;
	private MQ_WordPress_DAM_Client $client;
	private MQ_WordPress_DAM_Importer $importer;

	public function __construct(MQ_WordPress_DAM_Session_Store $store, MQ_WordPress_DAM_Client $client, MQ_WordPress_DAM_Importer $importer) {
		$this->store    = $store;
		$this->client   = $client;
		$this->importer = $importer;
	}

	public function register_routes(): void {
		register_rest_route(
			'mq-dam/v1',
			'/state',
			array(
				'methods'             => 'GET',
				'callback'            => array($this, 'state'),
				'permission_callback' => array($this, 'can_use_plugin'),
			)
		);

		register_rest_route(
			'mq-dam/v1',
			'/login',
			array(
				'methods'             => 'POST',
				'callback'            => array($this, 'login'),
				'permission_callback' => array($this, 'can_use_plugin'),
			)
		);

		register_rest_route(
			'mq-dam/v1',
			'/logout',
			array(
				'methods'             => 'POST',
				'callback'            => array($this, 'logout'),
				'permission_callback' => array($this, 'can_use_plugin'),
			)
		);

		register_rest_route(
			'mq-dam/v1',
			'/proxy',
			array(
				'methods'             => 'POST',
				'callback'            => array($this, 'proxy'),
				'permission_callback' => array($this, 'can_use_plugin'),
			)
		);

		register_rest_route(
			'mq-dam/v1',
			'/import',
			array(
				'methods'             => 'POST',
				'callback'            => array($this, 'import'),
				'permission_callback' => array($this, 'can_use_plugin'),
			)
		);
	}

	public function can_use_plugin(): bool {
		return current_user_can('upload_files');
	}

	public function state(WP_REST_Request $request): WP_REST_Response {
		$user_id = get_current_user_id();
		$state   = $this->store->get_state($user_id);

		return new WP_REST_Response(
			array(
				'state' => $state,
			)
		);
	}

	public function login(WP_REST_Request $request): WP_REST_Response {
		$user_id  = get_current_user_id();
		$domain   = esc_url_raw((string) $request->get_param('domain'));
		$email    = sanitize_email((string) $request->get_param('email'));
		$password = (string) $request->get_param('password');
		$code     = sanitize_text_field((string) $request->get_param('code'));

		$result = $this->client->login($user_id, $domain, $email, $password, $code);

		return new WP_REST_Response($result, empty($result['error']) ? 200 : 400);
	}

	public function logout(WP_REST_Request $request): WP_REST_Response {
		$this->store->clear(get_current_user_id());

		return new WP_REST_Response(array('ok' => true));
	}

	public function proxy(WP_REST_Request $request): WP_REST_Response {
		$user_id = get_current_user_id();
		$path    = sanitize_text_field((string) $request->get_param('path'));
		$method  = sanitize_text_field((string) ($request->get_param('method') ?: 'GET'));
		$body    = $request->get_param('body');
		$query   = $request->get_param('query');

		$result = $this->client->request_json(
			$user_id,
			$path,
			$method,
			is_array($body) ? $body : array(),
			is_array($query) ? $query : array()
		);

		return new WP_REST_Response($result, empty($result['error']) ? 200 : 400);
	}

	public function import(WP_REST_Request $request): WP_REST_Response {
		$user_id = get_current_user_id();
		$payload = $request->get_json_params();

		$result = $this->importer->import($user_id, is_array($payload) ? $payload : array());

		return new WP_REST_Response($result, empty($result['error']) ? 200 : 400);
	}
}
