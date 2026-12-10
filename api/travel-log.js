import { handleTravelLog } from '../server/travel-log.js';
export default (req, res) => handleTravelLog(req, res, process.env, { behindVercel: true });
