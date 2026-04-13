<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_Client {
	private MQ_WordPress_DAM_Session_Store $store;

	public function __construct(MQ_WordPress_DAM_Session_Store $store) {
		$this->store = $store;
	}

	public function login(int $user_id, string $domain, string $email, string $password, string $code = ''): array {
		$payload = array(
			'email'    => $email,
			'password' => $password,
		);

		if ('' !== $code) {
			$payload['code'] = $code;
		}

		$response = wp_remote_post(
			untrailingslashit($domain) . '/api/public/login/',
			array(
				'timeout' => 20,
				'headers' => array(
					'Accept'       => 'application/json',
					'Content-Type' => 'application/json',
				),
				'body'    => wp_json_encode($payload),
			)
		);

		return $this->handle_json_response($response, $user_id, untrailingslashit($domain), $email, true);
	}

	public function session(int $user_id): array {
		$state = $this->store->get_state($user_id);
		if (empty($state['domain'])) {
			return array();
		}

		$response = $this->request(
			$user_id,
			$state['domain'],
			'/api/users/self/',
			'GET'
		);

		return $this->handle_json_response($response, $user_id, $state['domain'], $state['email']);
	}

	public function request_json(int $user_id, string $path, string $method = 'GET', array $body = array(), array $query = array()): array {
		$state = $this->store->get_state($user_id);

		if (empty($state['domain'])) {
			return array('error' => 'MQ session is not configured.');
		}

		$response = $this->request($user_id, $state['domain'], $path, $method, $body, $query);

		return $this->handle_json_response($response, $user_id, $state['domain'], $state['email']);
	}

	public function download_to_temp(int $user_id, string $url_or_path, string $filename = ''): array {
		$state = $this->store->get_state($user_id);

		if (empty($state['domain'])) {
			return array('error' => 'MQ session is not configured.');
		}

		$url      = $this->normalize_url($state['domain'], $url_or_path);
		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 60,
				'headers' => $this->request_headers($user_id),
			)
		);

		if (is_wp_error($response)) {
			return array('error' => $response->get_error_message());
		}

		$status = wp_remote_retrieve_response_code($response);
		if ($status < 200 || $status >= 300) {
			return array('error' => sprintf('MQ download failed with status %d.', $status));
		}

		$tmp = wp_tempnam($filename ?: wp_basename(parse_url($url, PHP_URL_PATH) ?: 'mq-file'));
		if (! $tmp) {
			return array('error' => 'Failed to create a temporary file.');
		}

		$result = file_put_contents($tmp, wp_remote_retrieve_body($response));
		if (false === $result) {
			@unlink($tmp);
			return array('error' => 'Failed to write the downloaded file.');
		}

		$content_type = wp_remote_retrieve_header($response, 'content-type');
		$safe_name    = $filename ?: wp_basename(parse_url($url, PHP_URL_PATH) ?: 'mq-file');

		return array(
			'tmp_name' => $tmp,
			'name'     => sanitize_file_name($safe_name),
			'type'     => is_string($content_type) ? $content_type : '',
			'url'      => $url,
		);
	}

	private function request(int $user_id, string $domain, string $path, string $method = 'GET', array $body = array(), array $query = array()) {
		$url = $this->normalize_url($domain, $path);
		if (! empty($query)) {
			$url = add_query_arg($query, $url);
		}

		$args = array(
			'method'  => strtoupper($method),
			'timeout' => 30,
			'headers' => $this->request_headers($user_id),
		);

		if (! empty($body)) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode($body);
		}

		return wp_remote_request($url, $args);
	}

	private function request_headers(int $user_id): array {
		$headers = array(
			'Accept' => 'application/json',
		);
		$cookie  = $this->store->get_cookie_header($user_id);

		if ('' !== $cookie) {
			$headers['Cookie'] = $cookie;
		}

		return $headers;
	}

	private function handle_json_response($response, int $user_id, string $domain, string $email, bool $save_auth = false): array {
		if (is_wp_error($response)) {
			return array('error' => $response->get_error_message());
		}

		$status = wp_remote_retrieve_response_code($response);
		$body   = wp_remote_retrieve_body($response);
		$data   = json_decode($body, true);
		$data   = is_array($data) ? $data : array();

		if ($status >= 400) {
			$message = $data['detail'] ?? $data['message'] ?? sprintf('MQ request failed with status %d.', $status);
			return array_merge($data, array('error' => (string) $message, 'status' => $status));
		}

		$cookies = $this->extract_cookies($response);
		if ($save_auth && ! empty($cookies)) {
			$this->store->save_auth($user_id, $domain, $email, $cookies);
		}

		return $data;
	}

	private function extract_cookies($response): array {
		$headers = wp_remote_retrieve_headers($response);

		if (! is_object($headers) && ! is_array($headers)) {
			return array();
		}

		$set_cookie = method_exists($headers, 'offsetGet') ? $headers->offsetGet('set-cookie') : ($headers['set-cookie'] ?? array());
		$raw_values = is_array($set_cookie) ? $set_cookie : array($set_cookie);
		$cookies    = array();

		foreach ($raw_values as $value) {
			if (! is_string($value) || '' === $value) {
				continue;
			}
			$pair = explode(';', $value, 2)[0] ?? '';
			if ('' !== trim($pair)) {
				$cookies[] = trim($pair);
			}
		}

		return array_values(array_unique($cookies));
	}

	private function normalize_url(string $domain, string $path): string {
		if (preg_match('#^https?://#i', $path)) {
			return $path;
		}

		return untrailingslashit($domain) . '/' . ltrim($path, '/');
	}
}
