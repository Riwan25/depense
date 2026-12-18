import { Hono } from "hono";

import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { isAdmin, useAuth } from "@/middlewares/use-auth";
import { useLoggerContext } from "@/middlewares/use-logger-context";

import { categoriesRoutes } from "./categories";
import { categoryGroupsRoutes } from "./category-groups";
import { dashboardsRoutes } from "./dashboards";
import { healthRoutes } from "./health";
import { statsRoutes } from "./stats";
import { transactionsRoutes } from "./transactions";
import { versionRoutes } from "./version";

export const routes = new Hono()
  .use(useAuth)
  .post("/studio", isAdmin, async (c) => {
    const { query } = await c.req.json();
    const results = await prisma.$queryRawUnsafe(query.sql, ...query.parameters);
    return c.json([null, results]);
  })
  .on(["POST", "GET"], "/auth/*", (c) => auth.handler(c.req.raw))
  //////////////////////////////////////////////////
  // Add routes without logging middleware here
  //////////////////////////////////////////////////
  .use("*", useLoggerContext)
  //////////////////////////////////////////////////
  // Add routes with logging middleware applied here
  .route("/health", healthRoutes)
  .route("/version", versionRoutes)
  .route("/categories", categoriesRoutes)
  .route("/category-groups", categoryGroupsRoutes)
  .route("/transactions", transactionsRoutes)
  .route("/dashboards", dashboardsRoutes)
  .route("/stats", statsRoutes)

  //////////////////////////////////////////////////
  // Global error handler
  .onError((err, c) => {
    logger.error("Unhandled error occurred", {
      metadata: { error: err.message, stack: err.stack, ctx: err.cause, name: err.name },
    });
    return c.json({ message: "Internal Server Error" }, 500);
  });
