const mongoose = require("mongoose");
const env = require("./env");

const connectDB = async (uri = env.mongoUri) => {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  console.log(
    `[db] connected to ${mongoose.connection.host}/${mongoose.connection.name}`,
  );
};

module.exports = connectDB;
