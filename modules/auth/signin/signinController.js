const signInService = require("./signinService");
const {
  FailedResponse,
  ValidResponse,
  checkMissing,
} = require("../../../utils/http");
const APP_KEY_HEADER = process.env.APP_KEY_HEADER;

class SignInController {

  async signIn(req, res) {
    try {

      if (req.headers["x-app-key"] !== APP_KEY_HEADER) {
        return res.status(403).json({
            success: false,
            message: "Unauthorized origin",
          });      
      }

      const requiredFields = ["identifier", "password"];
      const { missing, message, missing_fields } = checkMissing(requiredFields, req.body);

      if (missing) {
        return res.status(400).json(new FailedResponse(message, { missing_fields }));
      }

      const { identifier, password } = req.body;
      const result = await signInService.signIn(identifier, password);

      if (!result.success) {
        return res.status(401).json(new FailedResponse(result.message));
      }

      return res.status(200).json(
        new ValidResponse(result.message, {
          token: result.token,
          user: result.user,
        })
      );
    } catch (error) {
      console.error("SignIn Error:", error);
      return res.status(500).json(
        new FailedResponse("Something went wrong during login", { error: error.message })
      );
    }
  }

  async loginSuccess(req, res) {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json(new FailedResponse("Unauthorized"));
      }

      return res.status(200).json(
        new ValidResponse("Login successful", {
          user,
          token: user.token,
        })
      );
    } catch (error) {
      console.error("Login Success Error:", error);
      return res.status(500).json(
        new FailedResponse("Something went wrong", { error: error.message })
      );
    }
  }

  async handleCallback(req, res) {
    const user = req.user;
    return res.status(200).json(
      new ValidResponse("LinkedIn login successful", {
        user,
        token: user.token,
      })
    );
  }

  async logout(req, res) {
    try {
      req.logout((err) => {
        if (err) {
          return res.status(500).json(new FailedResponse("Logout failed", { error: err.message }));
        }
        return res.redirect("/"); // or res.status(200).json(...)
      });
    } catch (error) {
      console.error("Logout Error:", error);
      return res.status(500).json(new FailedResponse("Something went wrong", { error: error.message }));
    }
  }
}

module.exports = new SignInController();
