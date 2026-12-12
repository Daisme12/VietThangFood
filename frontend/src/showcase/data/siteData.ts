/**
 * ============================================================================
 * DỮ LIỆU TĨNH WEBSITE GIỚI THIỆU THƯƠNG HIỆU VIETTHANGFOODS — HÀN CHÂU
 * ----------------------------------------------------------------------------
 * Toàn bộ đường dẫn ảnh (trong thư mục `frontend/public/showcase/`), tiêu đề,
 * mô tả sản phẩm, hotline, địa chỉ đều tập trung tại file này để anh/chị dễ
 * thay ảnh gốc hoặc chỉnh sửa nội dung nhanh nhất mà không cần tìm trong code UI.
 * ============================================================================
 */

export const SITE_INFO = {
  brandName: 'VIETTHANGFOODS',
  subBrand: 'Hàn Châu',
  tagline: 'Tinh hoa từ trà hảo hạng',
  logoUrl: '/logo-full.png',
  companyName: 'Công ty TNHH Chế Biến Thực Phẩm Việt Thắng',
  address: 'Tổ 2 Mạch Lũng, Thiên Lộc, TP Hà Nội',
  taxCode: '0109969184',
  legalRepresentative: 'Ông Tống Tiến Dũng',
  hotline: '0942996424 - 0916992464',
  hotlineRaw: '0942996424',
  workingHours: 'Thứ 2 – Chủ nhật | 08:00 – 21:00',
  email: 'Rauandan@gmail.com',
  facebookUrl: 'https://www.facebook.com/profile.php?id=100090437967560',
  copyright: 'Bản quyền thuộc về : Công ty TNHH Chế Biến Thực Phẩm Việt Thắng',
};

export interface NavCategoryItem {
  label: string;
  to: string;
  badge?: string;
}

export const CATALOG_NAV_ITEMS: NavCategoryItem[] = [
  { label: 'TINH HOA BẮC VIỆT- BST HÈ 2026', to: '/danh-muc/new-waves' },
  { label: 'TRÀ TRÁI CÂY HÀN CHÂU', to: '/danh-muc/fresh-juice' },
  { label: 'PANNA COTTA', to: '/danh-muc/panna-cotta' },
  { label: 'COFFEE', to: '/danh-muc/coffee' },
  { label: 'TRÀ SỮA 330ML', to: '/danh-muc/classic-330ml' },
  { label: 'GIẢI PHÁP PHA CHẾ 5T', to: '/danh-muc/giai-phap-chuoi' },
  { label: 'DÒNG GIÁ TỐT 250ML', to: '/danh-muc/good-price-250ml' },
  { label: 'SPECIAL TEA', to: '/danh-muc/special-tea' },
  { label: 'TRÀ GỪNG', to: '/danh-muc/tra-gung' },
];

export const MAIN_NAV_LINKS = [
  { label: 'TRANG CHỦ', to: '/trang-chu' },
  { label: 'VỀ CHÚNG TÔI', to: '/ve-chung-toi' },
  { label: 'TRỞ THÀNH ĐỐI TÁC', to: '/doi-tac' },
  { label: 'PHẢN ÁNH DỊCH VỤ', to: '/phan-anh' },
];

// ============================================================================
// 1. TRANG CHỦ (/trang-chu và / khi chưa đăng nhập)
// ============================================================================
export const HOME_DATA = {
  headline: 'Trà sữa Hàn Châu tự hào thương hiệu Việt',
  introParagraphs: [
    [
      { text: 'Chúng tôi tin rằng một sản phẩm tốt không chỉ đến từ công nghệ hay bao bì bắt mắt, mà bắt đầu từ ' },
      { text: 'tấm lòng người làm nghề', bold: true },
      { text: ' – biết chọn lựa cẩn thận, giữ gìn đạo đức, và đặt người tiêu dùng làm trung tâm.' },
    ],
    [
      { text: 'Tại Hàn Châu, mỗi chai trà không chỉ là một thức uống tiện lợi, mà là kết tinh của ' },
      { text: 'nguyên liệu sạch, quy trình chuẩn mực', bold: true },
      { text: ', và ' },
      { text: 'cam kết chân thành', bold: true },
      { text: ' với sức khỏe cộng đồng.' },
    ],
    [
      { text: 'Chúng tôi tự hào là một thương hiệu Việt – ' },
      { text: 'làm thật, làm tử tế, làm có trách nhiệm', bold: true },
      { text: '. Không ngừng sáng tạo, không ngừng gìn giữ giá trị truyền thống – để mỗi sản phẩm Hàn Châu khi đến tay bạn, đều là điều tốt lành.' },
    ],
  ],
  sections: [
    {
      id: 'convenience',
      scriptTitle: 'Convenience Store',
      subtitle: 'Giải pháp đồ uống tối ưu cho chuỗi nhà hàng & cửa hàng tiện ích 24/7',
      image: '/showcase/home-convenience.png',
      to: '/danh-muc/giai-phap-chuoi',
      bg: 'bg-[#f5f3ef]',
      overlayOnImage: true,
    },
    {
      id: 'bottled',
      scriptTitle: 'Tinh Hoa Bắc Việt',
      subtitle: 'Bộ sưu tập đồ uống đóng chai hiện đại, sẵn sàng thưởng thức mọi lúc mọi nơi',
      image: '/showcase/home-bst-1.png?v=2',
      secondImage: '/showcase/home-bst-2.png?v=2',
      to: '/danh-muc/new-waves',
      bg: 'bg-white',
    },
    {
      id: 'newwaves',
      scriptTitle: '2026 New Waves',
      subtitle: 'Bộ sưu tập hương vị đặc sắc mới: Cafe Trứng Muối, Trân Châu Đường Đen, Lý Chua Đen, Sen Vải Phúc Kiến',
      image: '/showcase/home-2026.png?v=2',
      to: '/danh-muc/new-waves',
      bg: 'bg-[#f7f7f5]',
    },
    {
      id: 'fresh-juice',
      scriptTitle: 'Fresh Juice Tea!',
      subtitle: 'Dòng sản phẩm từ trái cây tươi và cốt trái cây lên men tự nhiên',
      image: '/showcase/home-fresh-tea.png?v=2',
      to: '/danh-muc/fresh-juice',
      bg: 'bg-white',
    },
    {
      id: 'panna-cotta',
      scriptTitle: 'Panna Cotta',
      subtitle: 'Món tráng miệng mềm mịn chuẩn vị Ý kết hợp mứt trái cây tươi ngon',
      image: '/showcase/home-panna-cotta.png?v=2',
      to: '/danh-muc/panna-cotta',
      bg: 'bg-[#f5f5f5]',
    },
    {
      id: 'coffee',
      scriptTitle: 'The Coffee!',
      subtitle: '30% Arabica tuyển chọn & 70% Robusta đậm vị — Macchiato & Capuchino đóng chai tiện lợi',
      image: '/showcase/home-coffee.png?v=2',
      to: '/danh-muc/coffee',
      bg: 'bg-white',
    },
    {
      id: 'classic-330',
      scriptTitle: 'Classic Milk Tea 330ml',
      subtitle: 'Dòng trà sữa đóng chai 330ml kinh điển được yêu thích nhất tại hệ thống căng tin & siêu thị mini',
      image: '/showcase/home-classic-330.png?v=2',
      to: '/danh-muc/classic-330ml',
      bg: 'bg-[#f7f7f5]',
    },
    {
      id: 'good-price-250',
      scriptTitle: 'GoodPrice Size 250ml',
      subtitle: 'Rẻ hơn, tiết kiệm hơn — thiết kế chai 250ml nhỏ gọn, giá siêu tốt cho mọi điểm bán',
      images: [
        '/showcase/home-250-matcha.png?v=2',
        '/showcase/home-250-nguloc.png?v=2',
        '/showcase/home-250-nuong.png?v=2',
      ],
      to: '/danh-muc/good-price-250ml',
      bg: 'bg-white',
    },
  ],
  galleryStrip: [
    { image: '/showcase/home-strip-1.png', caption: 'Panna Cotta', to: '/danh-muc/panna-cotta' },
    { image: '/showcase/home-strip-2.png', caption: 'Trà Sữa Ô Long 330ml', to: '/danh-muc/classic-330ml' },
    { image: '/showcase/home-strip-3.png', caption: 'Coffee Macchiato', to: '/danh-muc/coffee' },
  ],
};

// ============================================================================
// 2. DANH MỤC TỔNG QUAN (/danh-muc — "Tự hào của chúng tôi")
// ============================================================================
export const CATALOG_OVERVIEW_DATA = {
  title: 'Tự hào của chúng tôi',
  paragraphs: [
    'Tại Hàn Châu, chúng tôi không chỉ tạo ra những thức uống – mà còn gửi gắm cả tâm huyết, bản sắc và niềm tin vào từng sản phẩm. Tự hào là thương hiệu Việt, chúng tôi cam kết mang đến những giải pháp đồ uống tinh khiết, an toàn và tiện lợi, phù hợp với lối sống hiện đại nhưng vẫn giữ được giá trị truyền thống.',
    'Chúng tôi tin rằng, sự khác biệt đến từ chất lượng thật và trái tim làm nghề – và chính điều đó đã làm nên Hàn Châu của hôm nay: Trẻ trung – Tử tế – Và luôn hướng về khách hàng.',
  ],
  featuredProducts: [
    {
      name: 'Panna Cotta',
      subtitle: 'Món tráng miệng mềm mịn chuẩn Ý',
      image: '/showcase/home-panna-cotta.png',
      to: '/danh-muc/panna-cotta',
    },
    {
      name: 'Hồng Trà Sữa 330ml',
      subtitle: 'Classic Milk Tea — Đậm vị trà đen',
      image: '/showcase/c330-1.png',
      to: '/danh-muc/classic-330ml',
    },
    {
      name: 'Coffee Macchiato',
      subtitle: '30% Arabica & 70% Robusta',
      image: '/showcase/prod-coffee-macchiato-alt.png',
      to: '/danh-muc/coffee',
    },
    {
      name: 'Trà Sữa Nướng',
      subtitle: 'Good Price 250ml — Thơm caramel',
      image: '/showcase/home-250-nuong.png',
      to: '/danh-muc/good-price-250ml',
    },
    {
      name: 'Lục Trà Nhài Sữa',
      subtitle: 'Ready To Go — Special Tea',
      image: '/showcase/prod-special-nhai.png?v=2',
      to: '/danh-muc/special-tea',
    },
    {
      name: 'Trà Sữa Matcha 330ml',
      subtitle: 'Bột trà xanh nguyên chất chuẩn vị Nhật',
      image: '/showcase/c330-5.png',
      to: '/danh-muc/classic-330ml',
    },
  ],
};

// ============================================================================
// 3. COFFEE MACCHIATO & CAPUCHINO (/danh-muc/coffee)
// ============================================================================
export const COFFEE_DATA = {
  heroImage: '/showcase/hero-coffee.jpg',
  heroVideo: '/showcase/hero-coffee.mp4',
  title: 'Coffee Machiato & Coffee Capuchino',
  description:
    'Macchiato & Capuchino Hàn Châu là sự hòa quyện tinh tế giữa 30% Arabica tuyển chọn và 70% Robusta đậm vị, tạo nên tầng hương thơm sâu lắng, hậu vị mạnh mẽ đầy lôi cuốn. Mỗi ngụm là một trải nghiệm cà phê Ý nguyên bản – đậm đà, mượt mà và sẵn sàng đồng hành cùng bạn ở bất cứ nơi đâu.',
  items: [
    {
      name: 'Coffee Machiato',
      tagline: 'Đậm đà, tỉnh thức',
      image: '/showcase/prod-coffee-capuchino.png',
      details:
        'Chiết xuất cà phê 30% Arabica thơm thanh kết hợp 70% Robusta đậm đà cùng lớp kem sữa mịn màng, mang lại cảm giác tỉnh táo tức thì cho ngày làm việc năng động.',
      volume: '250ml',
      storage: 'Bảo quản mát 3–5°C, ngon hơn khi uống lạnh.',
      popupTitle: 'CAFÉ MACCHIATO – HÀN CHÂU',
      popupSubtitle: 'Đậm vị cà phê – Mịn màng lớp kem sữa – Tiện lợi mang theo',
      productType: 'Đồ uống pha sẵn – Cà phê Macchiato',
      ingredients:
        'Nước tinh khiết, cà phê rang xay (30% Arabica – 70% Robusta), sữa béo thực vật, đường mía, muối biển, chất bảo quản Natrogen 0.05%.',
      usageSteps: [
        'Ngon nhất khi uống lạnh',
        'Lắc đều trước khi sử dụng',
        'Dùng trực tiếp, không cần pha chế',
      ],
      storageSteps: [
        'Bảo quản nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp',
        'Nhiệt độ bảo quản: 4–10°C',
        'Hạn sử dụng: 25 ngày kể từ ngày sản xuất (xem trên bao bì)',
      ],
    },
    {
      name: 'Coffee Capuchino',
      tagline: 'Béo ngậy, thơm ngon',
      image: '/showcase/prod-coffee-macchiato.png',
      details:
        'Hương cà phê rang xay hòa quyện cùng sữa béo ngậy cân bằng độ ngọt dịu, dễ uống, phù hợp cho cả buổi sáng nhẹ nhàng lẫn giờ nghỉ chiều.',
      volume: '250ml',
      storage: 'Bảo quản mát 3–5°C, lắc đều trước khi sử dụng.',
      popupTitle: 'CAFÉ CAPUCHINO – HÀN CHÂU',
      popupSubtitle: 'Ngậy vị sữa – Đậm đà cà phê – Sảng khoái từng ngụm',
      productType: 'Đồ uống pha sẵn – Cà phê Capuchino',
      ingredients:
        'Nước tinh khiết, cà phê rang xay (30% Arabica – 70% Robusta), sữa béo thực vật, đường mía, muối biển, chất bảo quản Natrogen 0.05%.',
      usageSteps: [
        'Ngon nhất khi uống lạnh',
        'Lắc đều trước khi sử dụng',
        'Dùng trực tiếp, không cần pha chế',
      ],
      storageSteps: [
        'Bảo quản nơi khô ráo, thoáng mát, tránh ánh nắng trực tiếp',
        'Nhiệt độ bảo quản: 4–8°C',
        'Hạn sử dụng: 25 ngày kể từ ngày sản xuất (xem trên bao bì)',
      ],
    },
  ],
};

// ============================================================================
// 4. READY TO GO — SPECIAL TEA (/danh-muc/special-tea)
// ============================================================================
export const SPECIAL_TEA_DATA = {
  heroImage: '/showcase/hero-special-tea.jpg',
  heroVideo: '/showcase/special-tea-banner.mp4',
  title: 'Ready To Go - Special Tea',
  tagline: 'Mở nắp ngay – Cân bằng vị trà nguyên bản chuẩn hiệu',
  description:
    'Dòng Ready to Go – Special Tea là sự kết hợp tinh tế giữa nguyên liệu chọn lọc và công nghệ pha chế hiện đại, mang đến trải nghiệm trà chuẩn vị – tiện lợi – đầy cảm hứng. Mỗi chai trà là một "tác phẩm" cân bằng giữa hương vị tự nhiên và phong cách sống hiện đại, phù hợp cho giới trẻ năng động, dân văn phòng và những ai yêu thích sự tinh tế trong từng ngụm trà.',
  featuredMossBlock: {
    name: 'Lục Trà Nhài Sữa',
    image: '/showcase/prod-special-nhai.png?v=2',
    paragraphs: [
      'Lục trà nhài sữa Hàn Châu là sự hòa quyện hoàn hảo giữa trà xanh thuần khiết, hoa nhài tự nhiên và sữa béo nhẹ, tạo nên một thức uống mượt mà, tươi mới nhưng vẫn đậm đà chiều sâu.',
      'Hương nhài thơm ngát nâng tầm vị trà, giúp thư giãn tinh thần – trong khi vị sữa nhẹ nhàng làm dịu đi mọi căng thẳng.',
    ],
  },
  alternatingItems: [
    {
      name: 'Trà Ô Long Cao Lửa',
      image: '/showcase/prod-special-olong.png?v=2',
      description:
        'Trà Ô Long Cao Lửa Hàn Châu là dòng trà rang kỹ đặc trưng, mang hương thơm nồng nàn, hậu vị sâu và ấm. Được chế biến từ những búp trà tuyển chọn qua quá trình rang lửa cao chuẩn Đài Loan, sản phẩm mang đến cảm giác vừa mạnh mẽ, vừa tinh tế rất "đắt" cho người yêu trà đậm vị.',
      imagePosition: 'right' as const,
    },
    {
      name: 'Trà Matcha Latte',
      image: '/showcase/prod-special-matcha.png?v=2',
      description:
        'Matcha Latte Hàn Châu là sự kết hợp hoàn hảo giữa bột trà xanh nguyên chất và sữa béo nhẹ, tạo nên một thức uống thanh mát, đầy năng lượng và tốt cho sức khỏe. Matcha được chọn lọc kỹ từ lá trà non, xay mịn theo công nghệ Nhật Bản, giữ trọn vị chát dịu và hậu ngọt đặc trưng. Một chai Matcha Latte vừa giúp tỉnh táo nhẹ nhàng, vừa là món quà "xanh" cho tâm hồn và cơ thể.',
      imagePosition: 'left' as const,
    },
  ],
};

// ============================================================================
// 5. FRESH JUICE — DETOX TEA & FRUIT (/danh-muc/fresh-juice)
// ============================================================================
export const FRESH_JUICE_DATA = {
  heroImage: '/showcase/fj-hero.png',
  phoneImage: '/showcase/fj-phone.png',
  bestsellerImage: '/showcase/fj-bestseller.png',
  introTitle: 'Một ly trà là một câu chuyện tử tế',
  introText:
    'Trong rất nhiều lựa chọn trên thị trường, chúng tôi hiểu rằng điều khách hàng cần không chỉ là hương vị – mà là niềm tin. Vì vậy, chúng tôi bắt đầu bằng việc làm đúng ngay từ những điều cơ bản nhất.',
  teaOriginTitle: 'Trà xanh Lai Châu — lựa chọn không dễ nhưng xứng đáng',
  teaOriginParagraphs: [
    'Lai Châu là vùng đất không ồn ào. Nơi ấy, những đồi trà xanh vẫn lặng lẽ lớn lên trên sườn núi cao, quanh năm đón nắng và sương. Chúng tôi chọn trà từ nơi ấy không phải vì dễ thu mua, mà vì tin vào giá trị của sự nguyên bản.',
    'Mỗi đợt thu hái đều được thực hiện thủ công, chọn lọc kỹ lưỡng để giữ lại những búp trà đạt chuẩn nhất. Trà sau đó được sơ chế nhẹ nhàng – không can thiệp sâu, không ướp hương, để giữ nguyên bản sắc riêng của giống trà bản địa.',
  ],
  fruitTitle: 'Chanh leo và dâu tằm — nhưng là cốt trái cây lên men tự nhiên',
  fruitIntro:
    'Thay vì dùng siro, chúng tôi chọn cách thủ công và chậm rãi hơn – đó là lên men cốt trái cây theo phương pháp truyền thống. Chanh leo và dâu tằm được xử lý kỹ lưỡng, lên men trong điều kiện kiểm soát, giúp phát triển hương vị tự nhiên, nhẹ nhàng và sâu hơn từng ngày.',
  bullets: [
    'Lục Trà Chanh Leo – thanh mát, rõ vị trà, chua nhẹ, không gắt.',
    'Trà Dâu Tằm – dịu dàng, hài hòa, có sắc đỏ tự nhiên và hương trái cây trầm ấm.',
  ],
  closingParagraphs: [
    'Chúng tôi không thêm hương liệu, không chọn đường tắt, không dùng công thức đại trà. Bởi vì chúng tôi tin rằng: điều chân thành luôn có chỗ đứng lâu dài.',
    'Mỗi chai trà khi đến tay khách hàng đều là kết quả của một quá trình tỉ mỉ, chỉn chu – từ việc chọn vùng nguyên liệu, cách ủ, đến cả cách đóng gói. Không cầu kỳ, không màu mè, nhưng đủ tinh tế để bạn cảm nhận được sự khác biệt.',
  ],
};

// ============================================================================
// 6. TRÀ GỪNG HÀN CHÂU (/danh-muc/tra-gung)
// ============================================================================
export const GINGER_TEA_DATA = {
  heroImage: '/showcase/hero-ginger.jpg',
  heroVideo: '/showcase/ginger-tea-banner.mp4',
  title: 'Trà Gừng Hàn Châu',
  subtitle:
    'Trà Gừng Hàn Châu là sự kết hợp độc đáo giữa trà đậm vị và gừng tươi xay tự nhiên, mang đến cảm giác ấm áp, tỉnh táo và dễ chịu cho cơ thể. Đây là lựa chọn lý tưởng cho những ngày se lạnh, lúc cần thư giãn hay khi bạn muốn tăng cường sức đề kháng một cách tự nhiên.',
  bannerBigNumber: '100%',
  bannerBigTitle: 'GỪNG VIỆT',
  bannerBigSub: 'KHÔNG HƯƠNG LIỆU',
  bannerImage: '/showcase/gung-100-banner.png',
  gridImage: '/showcase/gung-1.png',
  gridImages: [
    '/showcase/gung-1.png',
    '/showcase/gung-2.png',
    '/showcase/gung-3.png',
    '/showcase/gung-4.png',
    '/showcase/gung-5.png',
    '/showcase/gung-6.png',
  ],
  boxImage: '/showcase/gung-box.png?v=2',
  detailTitle: 'Ginger Tea',
  detailIntro:
    'Trà Gừng Hàn Châu – sự kết hợp hoàn hảo giữa gừng tươi tự nhiên và trà thượng hạng, mang đến hương vị ấm nồng, thanh mát, tốt cho sức khỏe, tiếp thêm năng lượng mỗi ngày.',
  highlights: [
    '100% gừng tự nhiên, chọn lọc.',
    'Không hương liệu tổng hợp, không phẩm màu.',
    'Quy trình sản xuất hiện đại, giữ trọn tinh dầu gừng.',
    'Thích hợp cho mùa lạnh, hỗ trợ tiêu hóa, tăng sức đề kháng.',
  ],
  packaging: 'Thùng 20 gói',
  usage:
    'Dùng thêm nước nóng khi pha với trà gừng, ngâm từ 3–5 phút, có thể thêm đường hoặc mật ong khi sử dụng.',
};

// ============================================================================
// 7. PANNA COTTA (/danh-muc/panna-cotta)
// ============================================================================
export const PANNA_COTTA_DATA = {
  heroImage: '/showcase/prod-panna-hero.png',
  singleImage: '/showcase/prod-panna-single.png',
  packImage: '/showcase/home-panna-cotta.png',
  title: 'Panna Cotta',
  storyParagraphs: [
    'Bánh panna cotta là một món tráng miệng nổi tiếng của Ý, có nguồn gốc từ vùng Piemonte, miền Bắc nước Ý. "Panna cotta" trong tiếng Ý có nghĩa là "kem nấu", và món ăn này đúng như tên gọi, được làm chủ yếu từ kem, sữa và đường, kết hợp với gelatin để tạo ra kết cấu mềm mịn, mượt mà.',
    'Mặc dù có nguồn gốc từ Ý, panna cotta đã trở thành một món ăn phổ biến trên toàn thế giới nhờ vào hương vị nhẹ nhàng và dễ làm. Quá trình chế biến khá đơn giản: kem tươi, sữa và đường được đun nóng rồi trộn với gelatin để tạo độ đông đặc. Sau đó, hỗn hợp này được đổ vào khuôn và để nguội trong tủ lạnh cho đến khi đông lại, tạo thành một món ăn có kết cấu giống như thạch mềm mịn.',
    'Điều làm panna cotta đặc biệt là sự linh hoạt trong việc kết hợp với các loại trái cây tươi, sốt trái cây, mật ong, sô-cô-la, hoặc các gia vị như vani, cà phê, hạt dẻ... giúp cho món ăn này có thể thay đổi theo sở thích và khẩu vị của mỗi người.',
  ],
  specs: [
    { label: 'Thành phần', value: 'Sữa Kem béo, Mứt Hoa quả, Đường kính, Gelatin, Chất bảo quản (E202)' },
    { label: 'Hướng dẫn sử dụng', value: 'Sử dụng ngay sau khi mở hộp, không sử dụng sản phẩm có dấu hiệu hỏng, chua, phan tầng tách lớp' },
    { label: 'Bảo quản', value: 'Tủ mát từ 3 đến 5 độ C' },
    { label: 'Hạn sử dụng', value: 'In trên bao bì' },
    { label: 'Quy cách đóng gói', value: 'Thùng 12 hũ (110ml/hũ)' },
  ],
};

// ============================================================================
// 8. CLASSIC MILK TEA 330ML (/danh-muc/classic-330ml)
// ============================================================================
export const CLASSIC_MILK_TEA_DATA = {
  heroImage: '/showcase/hero-classic-330.jpg',
  heroVideo: '/showcase/hero-classic-330.mp4',
  title: 'Classic Milk Tea 330ml',
  intro:
    'Dòng trà sữa đóng chai 330ml kinh điển của Hàn Châu — giữ trọn hương trà tự nhiên ủ mới mỗi ngày kết hợp sữa béo cân bằng, tiện lợi cho học sinh, sinh viên, dân văn phòng và các hệ thống cửa hàng tiện ích.',
  flavors: [
    {
      name: 'Hồng Trà Sữa 330ml',
      tagline: 'Đậm đà hương hồng trà cổ điển hòa quyện sữa thơm béo',
      image: '/showcase/c330-hongtra.png?v=2',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, cốt hồng trà nguyên chất, sữa thực vật, đường kính trắng.',
      storage: 'Bảo quản ngăn mát 3–5°C, lắc đều trước khi uống.',
    },
    {
      name: 'Trà Sữa Matcha 330ml',
      tagline: 'Vị trà xanh Nhật Bản thanh mát, hậu ngọt dịu nhẹ',
      image: '/showcase/c330-matcha.png?v=2',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, bột trà xanh matcha tuyển chọn, sữa béo nhẹ, đường kính trắng.',
      storage: 'Bảo quản ngăn mát 3–5°C, ngon hơn khi uống lạnh.',
    },
    {
      name: 'Trà Sữa Ô Long 330ml',
      tagline: 'Hương trà Ô Long rang nhẹ đặc trưng, thơm sâu lắng',
      image: '/showcase/c330-3.png?v=5',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, cốt trà Ô Long ủ chuẩn nhiệt độ, sữa béo, đường kính trắng.',
      storage: 'Bảo quản ngăn mát 3–5°C, sử dụng trong ngày sau khi mở nắp.',
    },
    {
      name: 'Trà Sữa Nướng 330ml',
      tagline: 'Hương caramel nướng nồng ấm, béo ngậy khó cưỡng',
      image: '/showcase/c330-nuong.png?v=2',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, cốt trà đen, đường nướng caramel, sữa béo thực vật.',
      storage: 'Bảo quản ngăn mát 3–5°C, lắc đều trước khi thưởng thức.',
    },
    {
      name: 'Lục Trà Nhài Sữa 330ml',
      tagline: 'Hương hoa nhài tự nhiên thanh tao cùng nền trà xanh dịu nhẹ',
      image: '/showcase/c330-lai.png?v=2',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, cốt lục trà ướp hoa nhài tự nhiên, sữa béo nhẹ, đường kính.',
      storage: 'Bảo quản ngăn mát 3–5°C, ngon hơn khi dùng lạnh.',
    },
    {
      name: 'Trà Sữa Thái Xanh 330ml',
      tagline: 'Hương trà Thái xanh thơm mát kết hợp sữa béo dịu nhẹ',
      image: '/showcase/c330-thai.png?v=2',
      volume: '330ml',
      ingredients: 'Nước tinh khiết, cốt trà Thái xanh tuyển chọn, sữa thực vật, đường kính.',
      storage: 'Bảo quản ngăn mát 3–5°C, lắc kỹ trước khi uống.',
    },
  ],
};

// ============================================================================
// 9. GOOD PRICE 250ML (/danh-muc/good-price-250ml)
// ============================================================================
export const GOOD_PRICE_250_DATA = {
  heroImage: '/showcase/g250-traicay.png',
  heroVideo: '/showcase/good-price-banner.mp4',
  title: 'Good price 250ml',
  intro:
    'Dòng sản phẩm Good Price 250ml được nghiên cứu riêng để tối ưu chi phí cho khách hàng và đối tác bán lẻ — dung tích 250ml vừa vặn cho một lần thưởng thức, vẫn giữ trọn chất lượng nguyên liệu thật từ Hàn Châu.',
  subHeadline: 'Rẻ hơn, tiết kiệm hơn',
  subNote: 'Trọn vị ngon trong chai nhỏ gọn 250ml',
  groupBannerImage: '/showcase/g250-traicay.png',
  cards: [
    {
      id: 'nuong-250',
      name: 'Trà Sữa Nướng',
      image: '/showcase/g250-11.png',
      summary: 'Hương vị trà sữa nướng caramel thơm ngậy, độ ngọt hài hòa dễ uống.',
      ingredients: ['Cốt trà đen ủ mới', 'Đường nướng caramel', 'Sữa béo thực vật', 'Nước tinh khiết'],
      usage: 'Lắc đều trước khi uống. Ngon hơn khi ướp lạnh ở 3–5°C.',
    },
    {
      id: 'sua-ngo-250',
      name: 'Sữa Ngô Lúa Mạch',
      image: '/showcase/g250-10.png',
      summary: 'Ngô ngọt kết hợp lúa mạch thơm bùi, bổ dưỡng, phù hợp mọi lứa tuổi.',
      ingredients: ['Chiết xuất ngô ngọt tự nhiên', 'Lúa mạch', 'Sữa tươi / sữa thực vật', 'Đường kính trắng'],
      usage: 'Lắc đều trước khi dùng. Bảo quản mát 3–5°C.',
    },
    {
      id: 'matcha-250',
      name: 'Trà Sữa Matcha',
      image: '/showcase/g250-9.png',
      summary: 'Bột matcha nguyên chất hòa quyện sữa béo nhẹ, thanh mát đầy năng lượng.',
      ingredients: ['Bột matcha xanh nguyên chất', 'Sữa béo thực vật', 'Đường kính', 'Nước tinh khiết'],
      usage: 'Lắc đều trước khi dùng. Dùng ngay sau khi mở nắp.',
    },
  ],
};

// ============================================================================
// 10. 2026 NEW WAVES (/danh-muc/new-waves)
// ============================================================================
export const NEW_WAVES_DATA = {
  title: '"Tinh Hoa Bắc Việt": Câu Chuyện Của Sự Chỉn Chu Và Lòng Thành Kính Với Hương Vị',
  introParagraphs: [
    'Ở Hàn Châu, chúng tôi luôn tâm niệm rằng một thức uống ngon không đến từ những lời tung hô hoa mỹ hay các chiến dịch rầm rộ, mà bắt nguồn từ đôi bàn tay cần mẫn, sự am hiểu nguyên liệu và đạo đức của người làm nghề. Việc tạo ra một hương vị mới là cả một quá trình tĩnh lặng, đo lường và thử nghiệm không ngừng nghỉ.',
    'Với bộ sưu tập mới mang tên "Tinh Hoa Bắc Việt", Hàn Châu muốn gửi gắm một chút tình yêu xứ Bắc qua lăng kính của sự sáng tạo, nhưng vẫn giữ trọn vẹn cái "hồn", sự mộc mạc và chất lượng nguyên bản trong từng ngụm trà, ly cà phê.',
  ],
  heroImage: '/showcase/nw-hero.png',
  coffeeSection: {
    sectionTitle: 'Khám Phá Từng Hương Vị Trong "Tinh Hoa Bắc Việt"',
    itemTitle: 'Café Trứng Muối: Nét Đậm Đà Giao Thoa Mới Lạ',
    description:
      'Lấy cảm hứng từ văn hóa cà phê lâu đời, chúng tôi đặc biệt chú trọng vào việc giữ lại độ sánh đặc, đậm đà của cốt cà phê đen mộc mạc. Điểm nhấn của thức uống này là vị kem trứng muối được phối trộn tỉ mỉ đến mịn màng. Vị mằn mặn, béo ngậy tinh tế của trứng muối hòa quyện hoàn hảo mà không làm át đi hậu vị đắng sâu của cà phê. Đây là thành quả của sự căn chỉnh khắt khe trong kỹ thuật pha chế, đem lại trải nghiệm trọn vẹn cho những ai yêu mến cà phê truyền thống nhưng vẫn cởi mở với những biến tấu đương đại.',
    bottleImage: '/showcase/nw-trungmuoi.png?v=2',
    beansImage: '/showcase/nw-hatcafe.png?v=2',
  },
  tcddSection: {
    title: 'Trà Sữa Trân Châu Đường Đen: Sự Chân Thành Qua Từng Cấp Độ Ngọt',
    description:
      'Không chạy theo vị ngọt gắt hay những chất điều vị công nghiệp, Hàn Châu chọn cách tiếp cận cân bằng và tự nhiên hơn. Nền trà được ủ ở nhiệt độ và thời gian chuẩn xác để chiết xuất tối đa hương thơm, sau đó hòa quyện cùng dòng sữa thanh mát. Trái tim của thức uống nằm ở phần trân châu thuỷ tinh, được phối đường đen nguyên bản, cho ra hạt trân châu giòn thơm, ngấm vị và giữ trọn sự tự nhiên. Mỗi ly trà sữa là một minh chứng cho sự kiên nhẫn và trân trọng những giá trị giản đơn của người thợ.',
    image: '/showcase/nw-tcdd.png?v=2',
  },
  lyChuaSection: {
    title: 'Trà Lý Chua Đen: Thanh Âm Tươi Mát Khởi Nguồn Từ Tự Nhiên',
    description:
      'Với mong muốn mang đến một thức uống giải nhiệt thanh lành, Trà Lý Chua Đen được chắt lọc từ những quả lý chua (blackcurrant) mọng nước nhất. Vị chua thanh, ngọt dịu tự nhiên của trái cây kết hợp cùng cốt trà êm ái tạo nên một tổng thể vô cùng sảng khoái và dễ chịu. Ở sản phẩm này, chúng tôi lùi lại phía sau để chính hương vị nguyên sơ, tươi mới của thiên nhiên được cất tiếng nói.',
    image: '/showcase/nw-lychua.png?v=2',
  },
  senVaiSection: {
    title: 'Trà Sen Vải Phúc Kiến: Thức Quà Thanh Tao, Đầy Tinh Tế',
    description:
      'Hương sen luôn mang một nét đẹp bình dị nhưng vô cùng cao quý trong văn hóa thưởng thức. Chúng tôi tiến hành ủ trà sen với sự tính toán tỉ mỉ để hương hoa quyện sâu vào cốt trà mà không bị chát, sau đó kết hợp cùng những quả vải Phúc Kiến cùi dày, ngọt lịm. Thức uống này đòi hỏi người pha chế phải thực sự khéo léo để thiết lập sự cân bằng tuyệt đối giữa hương sen thanh nhã và vị vải đậm đà. Kết quả là một ly trà êm dịu, thanh tao, đủ sức làm dịu lại những ngày hối hả.',
    image: '/showcase/nw-senvai.png?v=2',
    caption: 'Trà Sen Vải Phúc Kiến 330ml',
  },
  gratitudeTitle: 'Lời Tri Ân Từ Hàn Châu',
  gratitudeParagraphs: [
    'Bộ sưu tập "Tinh Hoa Bắc Việt" không đơn thuần là một danh mục sản phẩm mới bổ sung vào thực đơn. Đó là lời tự sự chân thành từ những người làm nghề tại Hàn Châu. Chúng tôi đặt tâm huyết vào từng chi tiết nhỏ nhất: từ việc kiểm soát chất lượng lá trà, hạt cà phê, cho đến kỹ thuật vận hành và pha chế tại quầy, để đảm bảo mỗi ly nước trao đến tay bạn đều là một tác phẩm của sự tận tâm.',
    'Kính mời bạn ghé thăm Hàn Châu để cùng chúng tôi nhâm nhi, chậm lại một nhịp và cảm nhận sự chân thành trong từng hương vị.',
  ],
  bottomStrip: [
    { name: 'Trà Sen Vải Phúc Kiến', image: '/showcase/nw-card-6.png' },
    { name: 'Trà Lý Chua Đen', image: '/showcase/nw-card-5.png' },
    { name: 'Trà Dâu Tằm', image: '/showcase/nw-card-4.png' },
    { name: 'Lục Trà Chanh Leo', image: '/showcase/nw-card-3.png' },
  ],
};

// ============================================================================
// 11. GIẢI PHÁP CHUỖI NHÀ HÀNG 5T (/danh-muc/giai-phap-chuoi)
// ============================================================================
export const B2B_SOLUTION_DATA = {
  problemSection: {
    title: 'Bạn đang đánh đổi điều gì để duy trì một quầy pha chế đồ uống ?',
    paragraphs: [
      'Nhân sự thay đổi thường xuyên, tay nghề thợ pha chế không đồng đều, tỷ lệ hao hụt nguyên vật liệu lỏng lẻo bào mòn lợi nhuận, và ngân sách phát triển sản phẩm (R&D) eo hẹp khiến menu dần cũ kỹ. Đó là vòng lặp "nỗi đau" dai dẳng mà bất kỳ người làm kinh doanh F&B nào cũng đang phải đối mặt mỗi ngày.',
      'Thế nhưng, sẽ ra sao nếu bạn có thể gỡ bỏ hoàn toàn những gánh nặng đó, mà vẫn giữ được chất lượng đồ uống ở mức đỉnh cao?',
    ],
    diagramImage: '/showcase/b2b-cost.png',
  },
  solutionSection: {
    title: 'GIẢI PHÁP TỪ SỰ THẤU HIỂU &\nKHOA HỌC VẬN HÀNH',
    paragraphs: [
      'Tại VietThangFoods, chúng tôi thấm nhuần một tư duy sâu sắc: "Thiết kế sản phẩm không chỉ là vẻ bề ngoài hay cảm giác mang lại. Thiết kế chính là cách mà sản phẩm đó vận hành".',
      'Một thức uống xuất sắc không chỉ cần ngon, mà nó còn phải vận hành mượt mà để giúp bạn giải phóng thời gian, tối ưu quy trình kiểm soát và bảo vệ biên độ lợi nhuận. Đó là lý do Hệ thống công thức V5 và Giải pháp 5T ra đời – một lời giải mang tính đột phá nhằm định hình lại hoàn toàn cách vận hành của các đối tác F&B.',
    ],
    diagramImage: '/showcase/b2b-5t.png',
  },
  fiveTSection: {
    title: 'Giải pháp 5T - 5 Trụ cột kiến tạo sự tự do trong kinh doanh',
    subtitle: 'CHUẨN HÓA VẬN HÀNH – TỐI ƯU LỢI NHUẬN CÙNG GIẢI PHÁP 5T',
    pillars: [
      {
        title: 'Tối giản yếu tố con người:',
        desc: 'Giải phóng cơ sở kinh doanh của bạn khỏi sự phụ thuộc vào thợ pha chế. Loại bỏ hoàn toàn rủi ro suy giảm chất lượng mỗi khi nhân sự nghỉ việc hay tay nghề kém.',
      },
      {
        title: 'Tiện lợi nhưng vẫn giữ chất lượng đồng nhất, nguyên bản:',
        desc: 'Kế thừa sự tử tế từ nguồn nguyên liệu tinh tuyển như Trà Shan Tuyết cổ thụ và cốt trái cây tươi bóc tách tự nhiên. Hệ thống dây chuyền sản xuất quy mô lớn cam kết 100% các mẻ nấu đều ổn định, đạt độ sánh mịn và đồng đều tuyệt đối (Premium Taste chuẩn vị quán).',
      },
      {
        title: 'Tối ưu giá thành tương đương tự pha chế:',
        desc: 'Bằng năng lực bóc tách cấu trúc giá vốn tối ưu đến từng đồng, chúng tôi kiểm soát tỷ lệ hao hụt dây chuyền ở mức cực hạn dưới 3%. Nhờ đó, đối tác nhận được mức giá đầu vào chỉ tương đương với chi phí tự vận hành, nhưng cắt giảm được toàn bộ chi phí chìm.',
      },
      {
        title: 'Tiết kiệm thời gian quản trị:',
        desc: 'Sản phẩm được định hình dưới dạng đóng chai/đóng lốc quy chuẩn chuyên nghiệp, sẵn sàng sử dụng tức thì. Khâu vận hành bốc xếp, kiểm soát hàng tồn kho và quản lý trở nên dễ dàng, minh bạch, giảm tải tối đa gánh nặng cho chủ quán.',
      },
      {
        title: 'Thay đổi linh hoạt, cập nhật tức thì:',
        desc: 'Với tư duy cải tiến liên tục, VietThangFoods luôn chủ động nghiên cứu và cập nhật công thức linh hoạt. Bạn luôn có được những sản phẩm hợp xu hướng nhất để đáp ứng thị hiếu khắt khe của thị trường mà không cần chi bất kỳ ngân sách R&D nào.',
      },
    ],
    cupsImage: '/showcase/home-convenience.png',
  },
  menuSection: {
    title: 'Hơn 200 nhà hàng vận hành chuỗi đang sử dụng Menu của chúng tôi',
    sublines: [
      'Với dòng sản phẩm trà đóng sẵn dung tích 1000ml, khách hàng chỉ cần dùng 200ml nước cốt + đá viên là thành 1 ly đồ uống thành phẩm chất lượng',
      'Chúng tôi tự hào cung cấp bộ sản phẩm đa dạng, phù hợp với nhu cầu thị trường và các concept mô hình thích hợp',
    ],
    menuCards: [
      '/showcase/b2b-slide-11.png',
      '/showcase/b2b-slide-6.png',
      '/showcase/b2b-slide-10.png',
      '/showcase/b2b-slide-5.png',
      '/showcase/b2b-slide-9.png',
      '/showcase/b2b-slide-4.png',
      '/showcase/b2b-slide-8.png',
      '/showcase/b2b-slide-3.png',
      '/showcase/b2b-slide-7.png',
      '/showcase/b2b-slide-2.png',
    ],
    closingText:
      'VietThangFoods không chỉ bán đồ uống, chúng tôi cung cấp một "giải pháp nguồn hàng tối ưu". Khi quy trình vận hành được tinh giản, hàng tồn kho được kiểm soát chuẩn xác và chất lượng luôn được bảo đảm an toàn tuyệt đối, đó chính là lúc doanh nghiệp của bạn sẵn sàng bứt phá doanh thu.',
  },
};

// ============================================================================
// 12. VỀ CHÚNG TÔI (/ve-chung-toi)
// ============================================================================
export const ABOUT_DATA = {
  heroImage: '/showcase/hero-about.jpg',
  heroVideo: '/showcase/hero-about.mp4?v=2',
  heroCaption: 'Từ một xưởng nhỏ tại Đông Anh — đến hành trình mang vị trà Việt vươn xa',
  openingParagraph:
    'Hàn Châu không được sinh ra từ phòng lab, cũng chẳng khởi đầu bằng những chiến lược kinh doanh hào nhoáng. Chúng tôi bắt đầu từ một căn xưởng nhỏ giữa làng nghề Đông Anh, Hà Nội, nơi những người trẻ cùng chung một niềm tin:',
  openingQuote: '“Nếu đã làm đồ uống – hãy làm bằng sự tử tế và lòng tự trọng nghề nghiệp.”',
  origin2022: {
    year: '2022',
    badge: 'Chương I · Khởi nguồn',
    paragraphs: [
      'Năm 2022, giữa vùng quê Đông Anh (Hà Nội), một nhóm người trẻ khởi sự bằng chính tấm lòng của mình, mong muốn tạo nên những sản phẩm đồ uống vừa ngon – vừa sạch – vừa đáng tin. Họ không có khởi đầu bằng những chiến dịch marketing đình đám, cũng không có hậu thuẫn tài chính lớn lao. Nhưng họ có thứ quan trọng nhất: “Sự tử tế trong cách nghĩ và sự nghiêm túc trong cách làm”.',
      'Thế là Công ty TNHH Chế Biến Thực Phẩm Việt Thắng ra đời, mang trong mình cái tên thương hiệu giản dị mà đầy trân trọng – Hàn Châu. Một cái tên thuần Việt, mềm mại, gợi nhớ đến sự thanh khiết, gần gũi và tinh tế – như chính những gì chúng tôi mong muốn gửi gắm trong từng sản phẩm.',
    ],
    certImages: ['/showcase/about-cert-1.png', '/showcase/about-cert-2.png'],
  },
  philosophy: {
    badge: 'Chương II · Con đường khó nhưng xứng đáng',
    title: 'Chúng tôi luôn tự hỏi:',
    questions: [
      'Làm thế nào để một chai đồ uống vừa ngon miệng, vừa an toàn mà vẫn giữ được hồn cốt Việt?',
      'Làm thế nào để sản phẩm tiện lợi nhưng không đánh đổi bằng hóa chất độc hại hay nguyên liệu không rõ nguồn gốc?',
    ],
    lead: 'Và rồi, chúng tôi chọn con đường khó: từng bước một, làm thật – làm sạch – làm lâu dài.',
    points: [
      'Tự tay chọn nguyên liệu: trà tươi, bột matcha nguyên chất, sữa béo nhập khẩu nhưng kiểm định chặt.',
      'Sản xuất bằng dây chuyền hiện đại – nhưng vẫn giữ các công thức truyền thống do chính đội ngũ nghiên cứu và thử nghiệm.',
      'Không dùng hương liệu gắt, không chất bảo quản vượt chuẩn, không lạm dụng chất tạo màu.',
    ],
    ingredientImages: [
      '/showcase/about-ing-1.jpg',
      '/showcase/about-ing-2.jpg',
      '/showcase/about-ing-3.jpg',
      '/showcase/about-ing-4.jpg',
    ],
  },
  firstGeneration: {
    badge: 'Chương III · Những viên gạch đầu tiên',
    paragraphs: [
      'Chúng tôi bắt đầu với những sản phẩm đơn giản. Nhưng từng dòng sản phẩm đều chứa đựng công thức được nghiên cứu kỹ lưỡng, định vị rõ ràng:',
      'Ready to Go – Special Tea: Đậm chất Việt, tiện lợi, không đánh mất bản sắc.',
      'Chúng tôi không đi nhanh, nhưng chúng tôi đi chắc.',
    ],
    images: [
      '/showcase/about-old-1.jpg',
      '/showcase/about-old-2.jpg',
      '/showcase/about-old-3.jpg',
      '/showcase/about-old-4.jpg',
    ],
  },
  rebrand2324: {
    badge: 'Chương IV · Bước chuyển mình',
    title: 'Thay đổi bộ nhận diện thương hiệu năm 2023 – 2024',
    bottleImages: [
      '/showcase/about-2324-1.jpg?v=2',
      '/showcase/about-2324-2.jpg?v=2',
      '/showcase/about-2324-3.jpg?v=2',
      '/showcase/about-2324-4.jpg?v=2',
      '/showcase/about-2324-5.jpg?v=2',
      '/showcase/about-2324-6.jpg?v=2',
    ],
    collageImages: [
      '/showcase/about-col-1.jpg',
      '/showcase/about-col-2.jpg',
      '/showcase/about-col-3.jpg',
      '/showcase/about-col-4.jpg',
      '/showcase/about-col-5.jpg',
      '/showcase/about-col-6.jpg',
      '/showcase/about-col-7.jpg',
      '/showcase/about-col-8.jpg',
    ],
  },
  identity2425: {
    badge: 'Chương V · Diện mạo hôm nay',
    title: 'Bộ nhận diện thương hiệu 2024 – 2025',
    productImages: [
      '/showcase/prod-coffee-macchiato.png?v=2',
      '/showcase/c330-7.png?v=2',
      '/showcase/prod-coffee-capuchino.png?v=2',
      '/showcase/c330-matcha.png?v=2',
      '/showcase/c330-lai.png?v=2',
      '/showcase/c330-nuong.png?v=2',
      '/showcase/c330-thai.png?v=2',
      '/showcase/g250-9.png?v=2',
      '/showcase/g250-10.png?v=2',
      '/showcase/g250-11.png?v=2',
      '/showcase/home-panna-cotta.png?v=2',
      '/showcase/c330-5.png?v=2',
    ],
  },
  closingBelief: {
    title: 'Chúng tôi tin:',
    lines: [
      'Người tiêu dùng Việt xứng đáng có những sản phẩm tốt hơn – an toàn hơn – đúng giá trị hơn.',
      'Một thương hiệu Việt hoàn toàn có thể vươn xa bằng chính nội lực chân thật và cách làm chỉn chu.',
    ],
    vision:
      'Tầm nhìn của Hàn Châu là trở thành thương hiệu đồ uống tử tế hàng đầu Việt Nam – không chỉ về số lượng bán ra, mà về niềm tin nhận lại.',
    mission:
      'Sứ mệnh của Hàn Châu là gìn giữ tinh hoa ẩm thực Việt bằng cách hiện đại hóa nó – để mỗi chai trà không chỉ là một thức uống, mà là một đại diện văn hóa.',
  },
};

// ============================================================================
// 13. TRỞ THÀNH ĐỐI TÁC (/doi-tac)
// ============================================================================
export const PARTNER_DATA = {
  title: 'Từ người tiêu dùng đến người đồng hành\n— chúng tôi gọi đó là đối tác',
  partnerImage: '/showcase/partner-portrait.png',
  quote:
    '"Chị tin thương hiệu \'Hàn Châu\' sau này sẽ rất phát triển. Vì các em luôn có tinh thần làm tốt hơn, thay đổi và làm nhiều thứ mới mẻ. Các em yêu sản phẩm và coi nó là lí tưởng. Vì vậy chị tin các em sẽ làm được"',
  personName: 'Bà Phạm Thị Thu Thảo',
  personTitle: 'Premier Market Development Partner – Đối tác phát triển thị trường hàng đầu',
  personOrg: 'CGO Vietthangfoods',
  introParagraphs: [
    'Khi sản phẩm bắt đầu lan tỏa từ căng tin trường học, quán trà nhỏ, đến các cửa hàng đồ ăn nhanh (fast food), chúng tôi nhận ra: Chúng tôi không chỉ làm sản phẩm cho người uống – mà còn cho người bán.',
    'Hàn Châu mong muốn trở thành một phần trong hệ sinh thái kinh doanh bền vững, nơi các cửa hàng tiện ích, tiệm đồ ăn nhanh, đại lý và nhà phân phối có thể dễ dàng tiếp cận nguồn hàng:',
  ],
  benefits: [
    'Giá sỉ tốt – bao bì đẹp – dễ bán',
    'Hạn sử dụng linh hoạt',
    'Sản phẩm phù hợp với mô hình Ready to Eat, Tiện ích 24/7, online, căng tin ...',
  ],
  closingLine:
    'Chúng tôi không chỉ bán cho bạn một thùng hàng – chúng tôi xây dựng cùng bạn một thị trường tử tế hơn.',
  profilePdfUrl: '/showcase/Ho-So-Nang-Luc-VietThangFoods-2026.pdf',
};

// ============================================================================
// 14. PHẢN ÁNH DỊCH VỤ (/phan-anh)
// ============================================================================
export const FEEDBACK_DATA = {
  heroImage: '/showcase/hero-feedback.jpg',
  heroVideo: '/showcase/hero-feedback.mp4?v=2',
  paragraphs: [
    'Tại Hàn Châu, chúng tôi hiểu rằng dù cố gắng đến đâu, vẫn có thể xảy ra những sai sót không mong muốn. Nhưng thay vì né tránh, chúng tôi lựa chọn đối diện và xử lý bằng sự tử tế và trách nhiệm.',
    'Nếu bạn gặp bất kỳ vấn đề nào liên quan đến sản phẩm – từ chất lượng, bao bì, vận chuyển đến trải nghiệm không như mong đợi – hãy cho chúng tôi biết. Mỗi phản hồi của bạn là cơ hội để chúng tôi hoàn thiện hơn và giữ trọn lời hứa về một thương hiệu đáng tin cậy.',
  ],
};
