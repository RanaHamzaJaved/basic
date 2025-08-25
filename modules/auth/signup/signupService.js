const User = require("../../../schema/user");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const STEP = {
  INIT: 1,  
  OTP: 2,        
  PASSWORD: 3,     
  NAME: 4,          
  GENDER: 5,        
  COMPLETE: 6      
};

class SignUpService {
  async signup(body) {

    const { phonenumber, countrycode, email, otp, password, firstname, lastname, gender } = body;
    if (!phonenumber && !email) {
      return { status: 400, success: false, message: "Phone number or email is required." };
    }

    const lookupField = phonenumber ? { phonenumber } : { email };
    let user = await User.findOne(lookupField);

    const otpTarget = phonenumber || email;
    if (!user) {
      const generatedOtp = Math.floor(1000 + Math.random() * 9000).toString();
      try {

        const newUserPayload = {
          status: 'otp_verified',
          countrycode,
          step: STEP.PASSWORD,
        };

        if (email) newUserPayload.email = email;
        if (phonenumber) newUserPayload.phonenumber = phonenumber;

        user = await new User(newUserPayload).save();
        return { status: 200, success: true, message: "User created. Proceed to step 3 (password).", step: STEP.PASSWORD };
      } catch (error) {
        console.error(err)
        return { status: 500, success: false, message: "Failed to create user", error: error.message };
      }
    }

    if(user.step && user.step >= 6){
      return { status: 400, success: false, message: "User already exists" };
    }


    if (user.step === STEP.PASSWORD) {
      if (!password) {
        return { status: 400, success: false, message: "Password is required.", step: STEP.PASSWORD };
      }
      if (!user.password) {
        user.password = await bcrypt.hash(password, 10);
        user.step = STEP.NAME;
        await user.save();
        return { status: 200, success: true, message: "Password saved. Proceed to step 3 (name).", step: STEP.NAME };
      }
    }

    if (user.step === STEP.NAME) {
      if (!firstname || !lastname) {
        return { status: 400, success: false, message: "First name and last name are required.", step: STEP.NAME };
      }
      if (!user.firstname || !user.lastname) {
        user.firstname = firstname;
        user.lastname = lastname;
        user.step = STEP.GENDER;
        await user.save();
        return { status: 200, success: true, message: "Name saved. Proceed to step 4 (gender).", step: STEP.GENDER };
      }
    }

    if (user.step === STEP.GENDER) {
      if (!gender) {
        return { status: 400, success: false, message: "Gender is required.", step: STEP.GENDER };
      }
      if (!user.gender) {
        user.gender = gender;
        user.step = STEP.COMPLETE;
        await user.save();

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '15d' });
        user.password = null
        return {
          status: 200,
          success: true,
          message: "Signup complete.",
          token,
          step: STEP.COMPLETE,
          user: user,
        };
      }
    }

    return { status: 200, success: true, message: "Signup is already complete.", step: STEP.COMPLETE };
  }

}

module.exports = new SignUpService();