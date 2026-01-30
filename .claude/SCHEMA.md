# Supabase Schema

Query:
SELECT 
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns 
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

Result:
| table_name          | column_name             | data_type                | is_nullable |
| ------------------- | ----------------------- | ------------------------ | ----------- |
| ad_generation_steps | id                      | uuid                     | NO          |
| ad_generation_steps | ad_id                   | uuid                     | NO          |
| ad_generation_steps | step_name               | text                     | NO          |
| ad_generation_steps | step_order              | integer                  | NO          |
| ad_generation_steps | input_data              | jsonb                    | YES         |
| ad_generation_steps | output_data             | jsonb                    | YES         |
| ad_generation_steps | duration_ms             | integer                  | YES         |
| ad_generation_steps | status                  | text                     | YES         |
| ad_generation_steps | error_message           | text                     | YES         |
| ad_generation_steps | metadata                | jsonb                    | YES         |
| ad_generation_steps | created_at              | timestamp with time zone | YES         |
| ad_generation_steps | completed_at            | timestamp with time zone | YES         |
| ad_layers           | id                      | uuid                     | NO          |
| ad_layers           | ad_id                   | uuid                     | NO          |
| ad_layers           | layer_order             | integer                  | NO          |
| ad_layers           | name                    | text                     | NO          |
| ad_layers           | image_url               | text                     | NO          |
| ad_layers           | storage_path            | text                     | YES         |
| ad_layers           | is_visible              | boolean                  | YES         |
| ad_layers           | opacity                 | real                     | YES         |
| ad_layers           | transform               | jsonb                    | YES         |
| ad_layers           | layer_type              | text                     | YES         |
| ad_layers           | metadata                | jsonb                    | YES         |
| ad_layers           | created_at              | timestamp with time zone | YES         |
| ad_layers           | updated_at              | timestamp with time zone | YES         |
| ad_layers           | blur_amount             | integer                  | YES         |
| ad_layers           | shadow_config           | jsonb                    | YES         |
| ad_layers           | typography_spec         | jsonb                    | YES         |
| ad_layers           | depth_level             | integer                  | YES         |
| ad_layers           | bleeds_edge             | boolean                  | YES         |
| assets              | id                      | uuid                     | NO          |
| assets              | user_id                 | uuid                     | NO          |
| assets              | file_name               | text                     | NO          |
| assets              | file_type               | text                     | NO          |
| assets              | file_size               | bigint                   | NO          |
| assets              | storage_path            | text                     | NO          |
| assets              | mime_type               | text                     | NO          |
| assets              | created_at              | timestamp with time zone | YES         |
| assets              | updated_at              | timestamp with time zone | YES         |
| assets              | is_logo                 | boolean                  | YES         |
| assets              | asset_category          | text                     | YES         |
| assets              | source_url              | text                     | YES         |
| assets              | description             | text                     | YES         |
| assets              | resolution_score        | integer                  | YES         |
| branding            | id                      | uuid                     | NO          |
| branding            | business_id             | uuid                     | NO          |
| branding            | created_at              | timestamp with time zone | YES         |
| branding            | updated_at              | timestamp with time zone | YES         |
| branding            | brand_colors            | jsonb                    | YES         |
| branding            | typography_styles       | ARRAY                    | YES         |
| branding            | brand_voice             | ARRAY                    | YES         |
| branding            | visual_style_tags       | ARRAY                    | YES         |
| branding            | tagline                 | text                     | YES         |
| branding            | value_props             | jsonb                    | YES         |
| branding            | words_to_avoid          | ARRAY                    | YES         |
| branding            | photography_style       | text                     | YES         |
| branding            | tone_descriptors        | jsonb                    | YES         |
| branding            | visual_profile          | jsonb                    | YES         |
| branding            | ad_guidance             | jsonb                    | YES         |
| branding            | scraped_pages           | ARRAY                    | YES         |
| branding            | homepage_screenshot_url | text                     | YES         |
| branding            | key_materials           | jsonb                    | YES         |
| business_profiles   | id                      | uuid                     | NO          |
| business_profiles   | user_id                 | uuid                     | NO          |
| business_profiles   | created_at              | timestamp with time zone | YES         |
| business_profiles   | updated_at              | timestamp with time zone | YES         |
| business_profiles   | business_name           | character varying        | YES         |
| business_profiles   | industry                | character varying        | YES         |
| business_profiles   | target_audience         | text                     | YES         |
| business_profiles   | business_description    | text                     | YES         |
| business_profiles   | source_url              | text                     | YES         |
| business_profiles   | last_scraped_at         | timestamp with time zone | YES         |
| business_profiles   | business_type           | text                     | YES         |
| business_profiles   | industry_category       | text                     | YES         |
| business_profiles   | has_product_images      | boolean                  | YES         |
| chat_messages       | id                      | uuid                     | NO          |
| chat_messages       | conversation_id         | uuid                     | NO          |
| chat_messages       | role                    | text                     | NO          |
| chat_messages       | content                 | text                     | NO          |
| chat_messages       | tokens_prompt           | integer                  | YES         |
| chat_messages       | tokens_completion       | integer                  | YES         |
| chat_messages       | tokens_total            | integer                  | YES         |
| chat_messages       | metadata                | jsonb                    | YES         |
| chat_messages       | created_at              | timestamp with time zone | YES         |
| conversations       | id                      | uuid                     | NO          |
| conversations       | user_id                 | uuid                     | NO          |
| conversations       | title                   | text                     | YES         |
| conversations       | total_tokens            | integer                  | YES         |
| conversations       | metadata                | jsonb                    | YES         |
| conversations       | created_at              | timestamp with time zone | YES         |
| conversations       | updated_at              | timestamp with time zone | YES         |
| generated_ads       | id                      | uuid                     | NO          |
| generated_ads       | user_id                 | uuid                     | NO          |
| generated_ads       | title                   | text                     | YES         |
| generated_ads       | original_prompt         | text                     | NO          |
| generated_ads       | enhanced_prompt         | text                     | YES         |
| generated_ads       | image_url               | text                     | YES         |
| generated_ads       | image_width             | integer                  | YES         |
| generated_ads       | image_height            | integer                  | YES         |
| generated_ads       | storage_path            | text                     | YES         |