const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    firstname: {
      type: String,
    },
    lastname: {
      type: String,
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    phonenumber: {
      type: String,
      unique: true,
      sparse: true,
    },
    countrycode: {
      type: String,
    },
    isphoneverified:{
      type: Boolean,
    },
    password: {
      type: String,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
    },
    role: {
      type: String,
      default: "user",
    },
    step: {
      type: Number,
    },
    provider: {
      type: String,
      enum: ["local", "linkedin", "google", "github"],
      default: "local",
    },
    providerId: {
      type: String,
      unique: true,
      sparse: true, // allow multiple nulls
    },

    profilePicture: {
      type: String,
    },
    locale: {
      type: Object,
    },
    image:{
      type: String,
    },
    interests: [String],
    education: [
      {
        institution: String,
        degree: String,
        year: Number,
      },
    ],
    about: {
      type: String
    },
    coins: {
      type: Number
    },
    fcmToken: {
      type: String
    },
    callStatus: {
      type: String,
      enum: ["available", "ringing", "in_call"],
      default: "available"
    },
    currentCall: {
      channelName: String,
      callerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
    }
  },
  { timestamps: true, autoIndex: true }
);

module.exports = mongoose.model("User", userSchema);
