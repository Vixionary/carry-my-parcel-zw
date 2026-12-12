variable "environment" {
  type        = string
  description = "Deployment environment: staging or production"
}

variable "location" {
  type        = string
  default     = "southafricanorth"
  description = "Primary Azure region (southafricanorth; fallback westeurope if SKU constrained)"
}

variable "postgres_admin_user" {
  type    = string
  default = "cmpadmin"
}

variable "postgres_admin_password" {
  type      = string
  sensitive = true
}

variable "postgres_sku" {
  type    = string
  default = "B_Standard_B1ms"
}

variable "postgres_storage_mb" {
  type    = number
  default = 32768
}

variable "redis_sku" {
  type    = string
  default = "Basic"
}

variable "redis_capacity" {
  type    = number
  default = 0
}

variable "image_tag" {
  type    = string
  default = "latest"
}

variable "use_bootstrap_image" {
  type        = bool
  default     = false
  description = "Set true on the very first apply before ACR images have been pushed, then re-apply with false once images exist in ACR."
}

variable "enable_front_door" {
  type        = bool
  default     = false
  description = "Enable Azure Front Door CDN/WAF (recommended true for production custom domains; optional in staging)."
}

variable "enable_live_payments" {
  type        = bool
  default     = false
  description = "Must remain false until POTRAZ, RBZ/aggregator & insurance approvals are confirmed."
}
