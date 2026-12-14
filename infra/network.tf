############################################################
# The scraper region's default network; the scraper only makes outbound calls
############################################################
data "aws_vpc" "scraper" {
  region  = var.scraper_region
  default = true
}

data "aws_subnets" "scraper" {
  region = var.scraper_region

  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.scraper.id]
  }
}
