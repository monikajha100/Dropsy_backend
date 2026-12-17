const vendorsRepository = require("./vendors.repository");

async function create(data) {
  return vendorsRepository.create(data);
}

async function list(filters) {
  return vendorsRepository.list(filters);
}

async function getById(id) {
  return vendorsRepository.findById(id);
}

async function update(id, data) {
  if (!(await vendorsRepository.existsById(id))) {
    return null;
  }

  return vendorsRepository.update(id, data);
}

async function updateStatus(id, status) {
  if (!(await vendorsRepository.existsById(id))) {
    return false;
  }

  await vendorsRepository.updateStatus(id, status);
  return true;
}

module.exports = { create, list, getById, update, updateStatus };
