let socketServer;

function setSocketServer(server) {
  socketServer = server;
}

function emitNotificationToUser(userId, notification) {
  if (!socketServer) return false;

  socketServer
    .to(`user:${String(userId)}`)
    .emit('notification:new', notification);
  return true;
}

module.exports = {
  setSocketServer,
  emitNotificationToUser,
};
