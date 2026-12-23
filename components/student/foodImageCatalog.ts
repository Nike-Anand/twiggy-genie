import type { MenuDish } from '@/types/api'

export const foodCategoryImages = {
  idli: '/food-images/menu/idli-sambar.png',
  'fried-rice': '/food-images/menu/egg-fried-rice.jpg',
  burger: '/food-images/burger.jpg',
  biryani: '/food-images/menu/vegetable-biryani.png',
  dosa: '/food-images/menu/masala-dosa.png',
  noodles: '/food-images/noodles.jpg',
  samosa: '/food-images/menu/samosa-pair.png',
  coffee: '/food-images/coffee.jpg',
  pizza: '/food-images/pizza.jpg',
} as const

const menuItemImages: Readonly<Record<string, string>> = {
  'aloo paratha': '/food-images/menu/aloo-paratha.jpg',
  'chicken biryani': '/food-images/menu/chicken-biryani.jpg',
  'chicken curry rice': '/food-images/menu/chicken-curry-rice.jpg',
  'chicken tikka wrap': '/food-images/menu/chicken-tikka-wrap.jpg',
  'chole bhature': '/food-images/menu/chole-bhature.jpg',
  'curd rice': '/food-images/menu/curd-rice.jpg',
  'dal tadka rice': '/food-images/menu/dal-tadka-rice.jpg',
  'egg fried rice': '/food-images/menu/egg-fried-rice.jpg',
  'gulab jamun': '/food-images/menu/gulab-jamun.jpg',
  'idli sambar': '/food-images/menu/idli-sambar.png',
  'lemon rice': '/food-images/menu/lemon-rice.jpg',
  'mango lassi': '/food-images/menu/mango-lassi.png',
  'masala chai': '/food-images/menu/masala-chai.png',
  'masala dosa': '/food-images/menu/masala-dosa.png',
  'paneer butter masala': '/food-images/menu/paneer-butter-masala.png',
  'paneer kathi roll': '/food-images/menu/paneer-kathi-roll.png',
  'paneer wrap': '/food-images/menu/paneer-wrap.png',
  'pav bhaji': '/food-images/menu/pav-bhaji.png',
  'vegetable rice bowl': '/food-images/menu/vegetable-rice-bowl.png',
  'samosa pair': '/food-images/menu/samosa-pair.png',
  'vegetarian thali': '/food-images/menu/vegetarian-thali.png',
  'tomato shorba': '/food-images/menu/tomato-shorba.png',
  'vada pav': '/food-images/menu/vada-pav.png',
}

function normalizeFoodName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function getDishImageUrl(
  item: Pick<MenuDish, 'name'> & { veg_type?: string },
): string {
  const normalized = normalizeFoodName(item.name)
  const direct = menuItemImages[normalized]
  if (direct) return direct

  const keywords: Array<[RegExp, string]> = [
    [/dosa/, '/food-images/menu/masala-dosa.png'],
    [/idli/, '/food-images/menu/idli-sambar.png'],
    [/biryani|briyani/, '/food-images/menu/vegetable-biryani.png'],
    [/paratha/, '/food-images/menu/aloo-paratha.jpg'],
    [/chole|bhature/, '/food-images/menu/chole-bhature.jpg'],
    [/gulab|jamun|sweet|dessert/, '/food-images/menu/gulab-jamun.jpg'],
    [/lassi|milkshake|shake/, '/food-images/menu/mango-lassi.png'],
    [/chai|coffee|tea/, '/food-images/menu/masala-chai.png'],
    [/paneer/, '/food-images/menu/paneer-butter-masala.png'],
    [/noodle|hakka|chowmein/, '/food-images/noodles.jpg'],
    [/pizza/, '/food-images/pizza.jpg'],
    [/burger/, '/food-images/burger.jpg'],
    [/samosa|vada|snack/, '/food-images/menu/samosa-pair.png'],
    [/rice|pulao|fried/, '/food-images/menu/vegetable-rice-bowl.png'],
    [/thali/, '/food-images/menu/vegetarian-thali.png'],
    [/soup|shorba/, '/food-images/menu/tomato-shorba.png'],
    [/chicken|mutton|fish|prawn|seafood/, '/food-images/menu/chicken-curry-rice.jpg'],
  ]
  for (const [pattern, image] of keywords) {
    if (pattern.test(normalized)) return image
  }
  return item.veg_type === 'nonveg'
    ? '/food-images/menu/chicken-curry-rice.jpg'
    : '/food-images/menu/vegetable-rice-bowl.png'
}
