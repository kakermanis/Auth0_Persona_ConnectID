function getByEmail(email, callback) {
  // Return null to indicate the user does not exist
  // This allows new users to sign up successfully
  return callback(null, null);
}
