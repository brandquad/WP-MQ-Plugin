<?php

if (! defined('ABSPATH')) {
	exit;
}

class MQ_WordPress_DAM_Importer {
	private MQ_WordPress_DAM_Client $client;

	public function __construct(MQ_WordPress_DAM_Client $client) {
		$this->client = $client;
	}

	public function import(int $user_id, array $payload): array {
		if (! function_exists('media_handle_sideload')) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
		}

		$download = $payload['download_url'] ?? $payload['mq_download_path'] ?? $payload['path'] ?? '';
		if (! is_string($download) || '' === $download) {
			return array('error' => 'Missing MQ download URL.');
		}

		$title    = isset($payload['title']) ? sanitize_text_field((string) $payload['title']) : '';
		$filename = isset($payload['filename']) ? sanitize_file_name((string) $payload['filename']) : '';
		$post_id  = isset($payload['post_id']) ? absint($payload['post_id']) : 0;
		$file     = $this->client->download_to_temp($user_id, $download, $filename);

		if (! empty($file['error'])) {
			return array('error' => $file['error']);
		}

		$sideload = array(
			'name'     => $file['name'],
			'type'     => $file['type'],
			'tmp_name' => $file['tmp_name'],
			'error'    => 0,
			'size'     => filesize($file['tmp_name']),
		);

		$post_data = array();
		if ('' !== $title) {
			$post_data['post_title'] = $title;
		}

		$attachment_id = media_handle_sideload($sideload, $post_id, null, $post_data);

		if (is_wp_error($attachment_id)) {
			@unlink($file['tmp_name']);
			return array('error' => $attachment_id->get_error_message());
		}

		update_post_meta($attachment_id, '_mq_dam_source_url', esc_url_raw($file['url']));

		if (! empty($payload['source_id'])) {
			update_post_meta($attachment_id, '_mq_dam_source_id', sanitize_text_field((string) $payload['source_id']));
		}

		$prepared = wp_prepare_attachment_for_js($attachment_id);
		if (! is_array($prepared)) {
			return array('error' => 'Attachment imported, but WordPress failed to prepare the media response.');
		}

		return array(
			'attachment' => $prepared,
		);
	}
}
