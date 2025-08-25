function checkMissing(fields, obj) {
  let missing_fields = [];

  for (let field of fields) {
    if (obj[field] === undefined || obj[field] === null) {
      missing_fields.push(field);
    }
  }
  if (missing_fields.length > 0) {
    return {
      missing: true,
      missing_fields: missing_fields,
      message: `Some ${
        missing_fields.length > 1 ? "fields are" : "field is"
      } missing`,
    };
  } else {
    return {
      missing: false,
      val: fields.length > 1 ? undefined : obj[fields[0]],
    };
  }
}

async function try_catch(promise, error) {
  try {
    return await promise;
  } catch (err) {
    error(err);
  }
}

class InternalServerError {
  constructor(err) {
    console.error(err);
    this.success = false;
    this.status = 500;
    this.message = "Internal Server Error";
  }
}

class FailedResponse {
  constructor(msg, fields) {
    //console.error(this);
    this.success = false;
    this.message = msg;
    if(msg == "Authorization token is expired"){ this.status = 440; }else{ this.status = 400 }
    for (const field in fields) {
      this[field] = fields[field];
    }
  }
}

class ValidResponse {
  constructor(msg, fields) {
    //console.log(this);
    this.success = true;
    this.message = msg;
    this.status = 200;
    for (const field in fields) {
      this[field] = fields[field];
    }
  }
}

module.exports = {
  ValidResponse,
  FailedResponse,
  InternalServerError,
  checkMissing,
  try_catch,
};
