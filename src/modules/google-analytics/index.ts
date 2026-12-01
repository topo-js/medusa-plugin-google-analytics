import { Module } from "@medusajs/framework/utils";
import GoogleAnalyticsModuleService from "./service";

export const GOOGLE_ANALYTICS_MODULE = "googleAnalytics";

export default Module(GOOGLE_ANALYTICS_MODULE, {
  service: GoogleAnalyticsModuleService,
});

export * from "./types";
