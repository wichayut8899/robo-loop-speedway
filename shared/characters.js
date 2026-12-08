// รายการตัวละครหุ่นยนต์ Low-poly ของเล่นสีสด (ใช้ร่วมกันทั้งเลือกตัวละครและสร้างโมเดล 3D)

export const ROBOT_CHARACTERS = Object.freeze([
  {
    id: 'robo-bolt',
    name: 'น้องสายฟ้า',
    shape: 'boxy',
    primary: '#ff595e',
    secondary: '#ffca3a',
    accent: '#ffffff',
    visor: '#1d3557',
  },
  {
    id: 'robo-bubble',
    name: 'น้องฟองฟู่',
    shape: 'round',
    primary: '#1982c4',
    secondary: '#64dfdf',
    accent: '#ffffff',
    visor: '#14213d',
  },
  {
    id: 'robo-sprout',
    name: 'น้องใบไม้',
    shape: 'antenna',
    primary: '#52b788',
    secondary: '#d8f3dc',
    accent: '#ffbe0b',
    visor: '#1b4332',
  },
  {
    id: 'robo-sunny',
    name: 'น้องตะวัน',
    shape: 'cat',
    primary: '#ff9f1c',
    secondary: '#fff3b0',
    accent: '#ff595e',
    visor: '#3d2c2e',
  },
  {
    id: 'robo-berry',
    name: 'น้องเบอร์รี',
    shape: 'dome',
    primary: '#9b5de5',
    secondary: '#f15bb5',
    accent: '#fee440',
    visor: '#240046',
  },
  {
    id: 'robo-mint',
    name: 'น้องมินต์',
    shape: 'rocket',
    primary: '#00bbf9',
    secondary: '#00f5d4',
    accent: '#ff6b6b',
    visor: '#0b2545',
  },
  {
    id: 'robo-coral',
    name: 'น้องปะการัง',
    shape: 'boxy',
    primary: '#ff6b6b',
    secondary: '#ffd166',
    accent: '#06d6a0',
    visor: '#2b2d42',
  },
  {
    id: 'robo-lime',
    name: 'น้องมะนาว',
    shape: 'cat',
    primary: '#8ac926',
    secondary: '#ffca3a',
    accent: '#1982c4',
    visor: '#1b4332',
  },
  {
    id: 'robo-peach',
    name: 'น้องพีช',
    shape: 'round',
    primary: '#ff70a6',
    secondary: '#ffd670',
    accent: '#ffffff',
    visor: '#4a154b',
  },
  {
    id: 'robo-sky',
    name: 'น้องก้อนเมฆ',
    shape: 'dome',
    primary: '#4ea8de',
    secondary: '#caf0f8',
    accent: '#ff9f1c',
    visor: '#03045e',
  },
]);

export function getCharacterById(id) {
  for (let i = 0; i < ROBOT_CHARACTERS.length; i += 1) {
    if (ROBOT_CHARACTERS[i].id === id) return ROBOT_CHARACTERS[i];
  }
  return ROBOT_CHARACTERS[0];
}
