const User = require("../../../schema/user");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

class SignInService {

  async signIn(identifier, password) {
    try {
      let user;
      if (/^\+?\d+$/.test(identifier)) {
        user = await User.findOne({
          $expr: {
            $eq: [{ $concat: ["$countrycode", "$phonenumber"] }, identifier],
          },
        });
      } else {
        user = await User.findOne({ email: identifier });
      }

      if (!user) {
        return { success: false, message: "User not found" };
      }

      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        return { success: false, message: "Invalid password" };
      }
      user.password = null;
      user.step = null

      const userObj = {
        id : user._id,
        firstname: user.firstname,
        lastname: user.lastname,
        gender: user.gender,
        education: user.education,
        interests: user.interests,
        phonenumber: user.phonenumber,
        countrycode: user.countrycode,
        image: user.image,
        coins: user.coins
      }

      const token = jwt.sign(
        { id: user._id, ...userObj },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "15d" }
      );

      return {
        success: true,
        message: "Login successful",
        token,
        user: userObj,
      };
    } catch (err) {
      return { success: false, message: "Login failed", error: err };
    }
  }

  async findOrCreateUser(profile) {
    const email = profile.emails?.[0]?.value;
    const name = profile.displayName || "Unknown";

    let user = await User.findOne({ email });

    if (!user) {
      user = new User({
        email,
        userName: name,
      });
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "15d" }
    );

    return {
      id: user._id,
      name: user.userName,
      email: user.email,
      token,
    };
  }
}

module.exports = new SignInService();
