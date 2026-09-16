function login(email, password, callback) {
  if (password === 'demo') {
    return callback(null, {
      user_id: 'demo_user_' + email.replace('@', '_').replace(/\./g, '_'),
      email: email
    });
  }
  
  return callback(new WrongUsernameOrPasswordError(email, 'Invalid credentials'));
}
