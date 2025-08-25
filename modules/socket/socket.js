const { verifyToken } = require("../../middleware/jwtauth");
const Chat = require("../../schema/eventChat");
const User = require("../../schema/user")
const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
const APP_ID = process.env.APP_ID;
const APP_CERT = process.env.APP_CERT;
const presentUsers = {};
const pastPairs = {}
let userProfilesByEvent = {};
const pairingLocks = new Map();
module.exports = function initializeSocketIO(io) {
    io.use((socket, next) => {
         console.log("Auth object:", socket.handshake.auth);
        console.log("Headers:", socket.handshake.headers);
        const token = socket.handshake.auth.token || socket.handshake.headers.token;
        console.log("Extracted token:", token);
        if (!token) {
            return next(new Error("Token missing"));
        }
        const user = verifyToken(token);
        if (!user) {
            const err = new Error("Unauthorized");
            err.data = { code: 401, message: "Invalid or expired token" };
            return next(err);
        }
        socket.user = user;
        socket.join(socket.user.id);
        next();
    });

    io.on("connection", (socket) => {
        console.log(`✅ ${socket.user.firstname} connected`);

        socket.on("join_waiting_room", async ({ eventId }) => {
            console.log(`📢 ${socket.user.firstname} called joined waiting room for ${eventId}`);
            if (!eventId) return;

            if (!presentUsers[eventId]) presentUsers[eventId] = new Set();
            if (!presentUsers[eventId].has(socket.user.id)){
                presentUsers[eventId].add(socket.user.id);
                socket.join(eventId);
            }

            await User.findByIdAndUpdate(socket.user.id, { callStatus: "available" });

            userProfilesByEvent[eventId] = await User.find(
                { _id: { $in: Array.from(presentUsers[eventId]) } },
                { image: 1, callStatus: 1, firstname: 1, lastname: 1 }
            ).lean();

            console.log(`📢 ${socket.user.firstname} joined waiting room for ${eventId}`);
            console.log("Users joined till yet", userProfilesByEvent);

            if (!presentUsers[eventId].has(socket.user.id)){
                removeUserFromPastPairs(eventId, socket.user.id);
            }
            io.to(eventId).emit("waiting_room_update", {
                eventId,
                count: presentUsers[eventId].size,
                profiles: userProfilesByEvent[eventId] || [],
            });
        });

        socket.on("leave", async ({ eventId, status }) => {
            console.log(`📢 ${socket.user.firstname} called leave event with status ${status}`);

            if (!eventId || !presentUsers[eventId]) return;
            if(status == "incall"){
                const idx = userProfilesByEvent[eventId]?.findIndex(
                    u => u._id.toString() === socket.user.id
                );
                if (idx > -1) {
                    userProfilesByEvent[eventId][idx].callStatus = "in_call";
                }
                await User.findByIdAndUpdate(socket.user.id, { callStatus: "in_call" });

                io.to(eventId).emit("waiting_room_update", {
                    eventId,
                    count: presentUsers[eventId]?.size || 0,
                    profiles: userProfilesByEvent[eventId] || [],
                });
                return;
            }

            await User.findByIdAndUpdate(socket.user.id, { callStatus: "available" });
            presentUsers[eventId].delete(socket.user.id);
            if (userProfilesByEvent[eventId]) {
                userProfilesByEvent[eventId] = userProfilesByEvent[eventId].filter(
                u => u._id.toString() !== socket.user.id
                );
            }

            if (presentUsers[eventId] && presentUsers[eventId].size === 0) {
                delete presentUsers[eventId];
                delete userProfilesByEvent[eventId];
                pairingLocks.delete(eventId);
                delete pastPairs[eventId];
            }

            removeUserFromPastPairs(eventId, socket.user.id);

            io.to(eventId).emit("waiting_room_update", {
                eventId,
                count: presentUsers[eventId]?.size || 0,
                profiles: userProfilesByEvent[eventId] || [],
            });
        });

        socket.on("private_message", async ({ eventId, toUserId, message }) => {
            try {
                const chat = await Chat.create({
                    eventId,
                    senderId: socket.user.id,
                    receiverId: toUserId,
                    message,
                    deliverAt: Date.now(),
                    status: "delivered"
                });

                const payload = {
                    eventId,
                    senderId: socket.user.id,
                    receiverId: toUserId,
                    message,
                    timestamp: chat.createdAt,
                    senderName: socket.user.firstname,
                };

                io.to(toUserId).emit("receive_message", payload);
                io.to(socket.user.id).emit("receive_message", payload);

            } catch (err) {
                console.error("Chat saving failed:", err);
                socket.emit("error", { message: "Failed to send." });
            }
        });

        socket.on("mark_as_seen", async ({ fromUserId, eventId }) => {
            try {
                const receiverId = socket.user.id;
                await Chat.updateMany(
                    {
                        senderId: fromUserId,
                        receiverId,
                        eventId,
                        status: "delivered",
                    },
                    {
                        $set: {
                            status: "seen",
                            seenAt: new Date(),
                        }
                    }
                );

                io.to(fromUserId).emit("messages_read", {
                    by: receiverId,
                    eventId,
                    timestamp: new Date(),
                });
            } catch (err) {
                console.error("Chat reading failed:", err);
                socket.emit("error", { message: "Failed to read." });
            }
        });

        socket.on("disconnect", async () => {
            console.log(`🚪 ${socket.user.firstname} disconnected`);

            for (const eventId in presentUsers) {
                presentUsers[eventId].delete(socket.user.id);
                if (presentUsers[eventId].size === 0) {
                    delete presentUsers[eventId];
                    delete userProfilesByEvent[eventId];
                    delete pastPairs[eventId];
                    pairingLocks.delete(eventId);
                }

                if (userProfilesByEvent[eventId]) {
                    userProfilesByEvent[eventId] = userProfilesByEvent[eventId].filter(
                        u => u._id.toString() !== socket.user.id
                    );
                }

                io.to(eventId).emit("waiting_room_update", {
                    eventId,
                    count: presentUsers[eventId]?.size || 0,
                    profiles: userProfilesByEvent[eventId] || [],
                });

                removeUserFromPastPairs(eventId, socket.user.id);

            }

            await User.findByIdAndUpdate(socket.user.id, { callStatus: "available" });
        });

    });

    setInterval(async () => {
        
        for (const eventId in presentUsers) {
        try{
            const isProcessing = await processPairing(eventId);
            if(isProcessing)continue;

            const usersSet = presentUsers[eventId];
            if (!usersSet){ 
                pairingLocks.delete(eventId);
                console.log("No user found")
                continue;
            }
            
            if (!pastPairs[eventId]) pastPairs[eventId] = new Set();

            let availableUsers = await User.find({
                _id: { $in: Array.from(presentUsers[eventId]) },
                callStatus: {$in : [ "available", null ] } 
            }).lean();

            if (availableUsers.length < 2) {
                console.log("Not enough users are available to pair")
                continue;
            }

            shuffle(availableUsers);
            for (let i = 0; i < availableUsers.length; i += 2) {
                if (i + 1 < availableUsers.length) {
                    const userAId = availableUsers[i]._id.toString();
                    const userBId = availableUsers[i + 1]._id.toString();

                    const pairKey = getPairKey(userAId, userBId);
                    if (pastPairs[eventId].has(pairKey)) continue;
                    pastPairs[eventId].add(pairKey);

                    const [userAProfile, userBProfile] = await Promise.all([
                        getUserProfile(userAId),
                        getUserProfile(userBId)
                    ]);

                    const response = await startCall(userAId,userBId )
                    if(!response.success){
                        await User.updateMany({_id : { $in : [userAId,userBId ] }}, { $set : { callStatus: "available"} });
                        console.log("Error starting call ",response.message)
                        continue;
                    }

                    io.to(userAId).emit("your_pair", { 
                        partnerId: userBId,
                        ...userBProfile,
                        ...response.payload
                    });

                    io.to(userBId).emit("your_pair", { 
                        partnerId: userAId,
                        ...userAProfile,
                        ...response.payload
                    });

                    const idx0 = userProfilesByEvent[eventId]?.findIndex(
                        u => u._id.toString() === userAId.toString()
                    );
                    if (idx0 > -1) {
                        userProfilesByEvent[eventId][idx0].callStatus = "ringing";
                    }

                    const idx1 = userProfilesByEvent[eventId]?.findIndex(
                        u => u._id.toString() === userBId.toString()
                    );
                    if (idx1 > -1) {
                        userProfilesByEvent[eventId][idx1].callStatus = "ringing";
                    }

                    console.log(`🤝 Auto-paired ${userAId} with ${userBId} for event ${eventId}`);
                } else {
                    // const userProfile = await getUserProfile(availableUsers[i]._id.toString());
                    // io.to(availableUsers[i]._id.toString()).emit("your_pair", { 
                    //     partnerId: null,
                    //     partnerProfile: null
                    // });
                }
            }
            io.to(eventId).emit("waiting_room_update", {
                eventId,
                count: presentUsers[eventId]?.size || 0,
                profiles: userProfilesByEvent[eventId] || [],
            });
        }catch(err){
            console.error(`Error pairing for event ${eventId}:`, err);
            continue;
        }finally{
            console.log("Releasing Lock")
            pairingLocks.delete(eventId);
        }
        }
    }, 15 * 1000);

};

async function getUserProfile(userId) {
    const user = await User.findById(userId).lean();
    if (!user) return null;

    return {
        id: user._id,
        firstname: user.firstname,
        lastname: user.lastname,
        gender: user.gender,
        education: user.education,
        interests: user.interests,
        phonenumber: user.phonenumber,
        countrycode: user.countrycode,
        image: user.image
    };
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

async function startCall(callerUid, receiverUserId ){
    try {
      const receiver = await User.findOne({ _id: receiverUserId });
      // if (receiver.callStatus !== "available") {
      //     return { success: false, status: 409, message: "User is already in a call or ringing" };
      // }

      const safeId = (Date.now().toString(36) + Math.random().toString(36).substring(2, 6)).toLowerCase();
      const channelName = `call_${safeId}`;

        await User.updateMany(
        { _id: { $in: [receiverUserId, callerUid] } },
        {
            $set: {
            callStatus: "ringing",
            currentCall: {
                channelName: channelName,
                callerId: callerUid
            }
            }
        }
        );

      const expireTime = 3600;
      const currentTimestamp = Math.floor(Date.now() / 1000);
      const privilegeExpireTime = currentTimestamp + expireTime;
      const uid = 0;  //Math.floor(Math.random() * 1000000000)

      const token = RtcTokenBuilder.buildTokenWithUid(
        APP_ID,
        APP_CERT,
        channelName,
        uid,
        RtcRole.PUBLISHER,
        privilegeExpireTime
      );

      setTimeout(async () => {
        const currentReceiver = await User.findById(receiverUserId);
        if (currentReceiver && currentReceiver.callStatus === "ringing" &&
            currentReceiver.currentCall?.channelName === channelName) {
            console.log("No response, ending call...");

            await User.updateMany(
              { _id: { $in: [receiverUserId, callerUid] } },
              { callStatus: "available", currentCall: null }
            );
          }
      }, 60000);

      const payload = {
          title: 'Incoming Call',
          body: 'You have an incoming call. Tap to join.',
          channelName,
          callerUid: uid.toString(),
          type: "incoming_call",
          token: token.toString()         
      };

      return { message: 'Successfully fetched', status : 200, success : true, payload }
    } catch (err) {
        await User.updateMany(
              { _id: { $in: [receiverUserId, callerUid] } },
              { callStatus: "available", currentCall: null }
        );
        console.error(err);
        return { message: err.message, status : 500, success : false }
    }
}

function getPairKey(userId1, userId2) {
    return userId1 < userId2
        ? `${userId1}-${userId2}`
        : `${userId2}-${userId1}`;
}

function pairHasUser(pairKey, userId) {
    const [u1, u2] = pairKey.split("-");
    return u1 === userId || u2 === userId;
}

async function processPairing(eventId) {
    try {
        if (pairingLocks.get(eventId)) {
            console.log(`Pairing already in progress for ${eventId}, skipping.`);
            return true;
        }
        console.log(`Starting pairing for ${eventId}`);
        pairingLocks.set(eventId, true);
        return false
    } catch (err) {
        console.error(`Error pairing for ${eventId}:`, err);
        return true
    }
}

function removeUserFromPastPairs(eventId, userId) {
    if (!pastPairs[eventId]){
        console.log("No pair exists")
         return;
    }
    for (const pairKey of [...pastPairs[eventId]]) {
        if (pairHasUser(pairKey, userId.toString())) {
            pastPairs[eventId].delete(pairKey);
            console.log(` ${userId} Removed from pair ${pairKey}`)
        }
    }
}