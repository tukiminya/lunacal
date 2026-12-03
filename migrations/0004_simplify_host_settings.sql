-- Remove brand/service name and unused contact email from host_settings for personal self-hosted use

ALTER TABLE host_settings DROP COLUMN brand_name;
ALTER TABLE host_settings DROP COLUMN email;
