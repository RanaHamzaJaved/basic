require("dotenv").config();

const createError = require("http-errors");
const express = require("express");
const path = require("path");
const cors = require("cors");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const mongoose = require("mongoose");
const expressip = require("express-ip");

const { db_connection } = require('./config/db');

const app = express();

app.set("views", path.join(__dirname, "views"));
app.set("view engine", "jade");
app.use(logger("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(compression());
app.use(cors());
app.use(express.static(path.join(__dirname, "public")));
app.use(expressip().getIpInfoMiddleware);

app.use("/uploads", express.static("uploads"));

const routeHandler = require('./modules/routes/route');
app.use("/api/v1", routeHandler);

;(async () => {
  try {
    await db_connection();
  } catch (err) {
    console.error('Error connecting to the database:', err);
  }
})();

app.use(function (req, res, next) {
  next(createError(404));
});

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "API is up and running 🚀",
  });
});


app.use(function (err, req, res, next) {
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
    error: process.env.NODE_ENV === "development" ? err : {},
  });
});



module.exports = app;
