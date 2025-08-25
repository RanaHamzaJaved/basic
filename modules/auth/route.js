const express = require('express');
const router = express.Router();
const signupController = require("./signup/signupController");
const signinController = require("./signin/signinController");

router.route("/register").post(signupController.signUp);
router.route("/login").post(signinController.signIn);

module.exports = router;
